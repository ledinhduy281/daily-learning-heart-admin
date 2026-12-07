import {dates, windowDays, workflows} from "./monitor.mjs";

export const sources = {pubmed:"PubMed",clinicaltrials:"ClinicalTrials.gov",openfda:"openFDA"};
const metrics = ["dau","wau","mau","fresh","returning"];
const number = value => Number.isFinite(value) && value >= 0 ? value : null;
const minutes = (time) => {
  const date = new Date(time);
  if (!time || !Number.isFinite(date.getTime())) return null;
  const [h,m,s] = dates(date).time.split(":").map(Number);
  return h*60+m+s/60;
};

export function publicSeries(history, now) {
  const days = windowDays(now).reverse();
  const byDay = fn => days.map(date => fn(history.days?.[date] || {}));
  const runs = workflows.map(file => {
    const byDate = {};
    for (const run of Object.values(history.workflowRuns?.[file] || {})) {
      if (!run?.updated || !Number.isFinite(Date.parse(run.updated))) continue;
      (byDate[dates(new Date(run.updated)).date] ||= []).push(run);
    }
    return {
      outcomes:days.map(date => {
        const entries = byDate[date];
        if (!entries) return null;
        const count = predicate => entries.filter(predicate).length;
        return {success:count(run => run.conclusion === "success"), failure:count(run => run.conclusion === "failure"),
          other:count(run => !["success","failure"].includes(run.conclusion))};
      }),
      durations:days.map(date => byDate[date]?.flatMap(run => {
        const start = Date.parse(run.startedAt);
        const end = Date.parse(run.completedAt);
        return Number.isFinite(start) && end >= start ? [(end-start)/60000] : [];
      }) || [])
    };
  });
  return {
    days,
    lessonState:byDay(day => day.lesson?.state || "no_data"),
    evidenceState:byDay(day => day.evidence?.state || "no_data"),
    lessonSlo:byDay(day => day.lesson?.slo || "missing"),
    evidenceSlo:byDay(day => day.evidence?.slo || "missing"),
    firstLive:byDay(day => minutes(day.firstLiveObservedAt)),
    quizzes:["quizStored","quizValid"].map(key => byDay(day => number(day[key]))),
    sourceStates:Object.keys(sources).map(key => byDay(day => day.sources?.[key]?.status || "no_data")),
    sourceCounts:Object.keys(sources).map(key => byDay(day => number(day.sources?.[key]?.records))),
    runs
  };
}

export function usageSeries(dailyTotals, now) {
  const days = windowDays(now).reverse();
  const totals = new Map(dailyTotals.map(row => [row.date,row]));
  return {days,...Object.fromEntries(metrics.map(key => [key,days.map(date => number(totals.get(date)?.[key]))]))};
}

const palette = ["green","blue","orange","purple","gray"].map(color => `var(--chart-${color})`);
const statePalette = {
  ok:palette[0], met:palette[0], partial:palette[2], stale:palette[2],
  deploy_failed:"var(--color-chart-deadline)", missed:"var(--color-chart-deadline)",
  unavailable:"var(--color-chart-deadline)", no_data:"var(--chart-empty)", missing:"var(--chart-empty)"
};
const make = (tag,value) => Object.assign(document.createElement(tag),{textContent:value});
let chartId = 0;
const svgNode = (tag, attrs, label) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
  for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
  if (label) el.append(svgNode("title",{},null)), el.firstChild.textContent = label;
  return el;
};
function frame(title, height, legend, note) {
  const figure = make("figure","");
  const width = 440;
  const svg = svgNode("svg",{width,height,viewBox:`0 0 ${width} ${height}`,role:"img","aria-label":title});
  figure.append(make("figcaption",title),svg);
  const key = make("div","");
  key.className = "legend";
  for (const [name,color] of legend) {
    const item = make("span",name);
    item.style.setProperty("--swatch",color);
    key.append(item);
  }
  if (legend.length) figure.append(key);
  if (note) {
    const p = make("p",note);
    p.className = "chart-note";
    figure.append(p);
  }
  return {figure,svg};
}
function label(svg, x, y, value, anchor = "start") {
  const text = svgNode("text",{x,y,fill:"var(--color-ink-mute)","text-anchor":anchor});
  text.textContent = value;
  svg.append(text);
}
function dateLabels(svg, days, y) {
  label(svg,54,y,days[0]);
  label(svg,426,y,days.at(-1),"end");
}
export function chartRows(days, series, display, missing) {
  return days.map((day,i) => [day,...series.map(row => {
    const value = row[i];
    return Array.isArray(value) ? value.map(display).join(", ") || missing :
      value == null ? missing : String(display(value));
  })]);
}
function appendChartTable(figure, svg, title, days, series, names, t, display) {
  const description = make("p",t.chartTableHint);
  description.className = "visually-hidden";
  description.id = `chart-description-${++chartId}`;
  svg.setAttribute("aria-describedby",description.id);
  const details = make("details","");
  const table = make("table","");
  const header = table.createTHead().insertRow();
  for (const name of [t.date,...names]) header.append(Object.assign(make("th",name),{scope:"col"}));
  const body = table.createTBody();
  for (const [date,...values] of chartRows(days,series,display,t.missing)) {
    const row = body.insertRow();
    row.append(Object.assign(make("th",date),{scope:"row"}),...values.map(value => make("td",value)));
  }
  const caption = table.createCaption();
  caption.textContent = title;
  caption.className = "visually-hidden";
  details.append(make("summary",t.chartTable),table);
  figure.append(description,details);
}
export function statusChart(title, days, series, names, t, keys) {
  const height = series.length*43+28;
  const {svg,figure} = frame(title,height,keys.map(key => [t[key],statePalette[key]]));
  series.forEach((row,i) => {
    label(svg,54,i*43+15,names[i]);
    row.forEach((state,j) => svg.append(svgNode("rect",{
      x:54+j*12.4,y:i*43+22,width:10.4,height:13,rx:2,fill:statePalette[state]
    },`${days[j]} · ${names[i]} · ${t[state]}`)));
  });
  dateLabels(svg,days,height-6);
  appendChartTable(figure,svg,title,days,series,names,t,value => t[value]);
  return figure;
}
export function numericChart(title, days, series, names, t, {deadline, format, dots = false, note = ""} = {}) {
  const fractions = value => Math.round(value*10)/10;
  const display = format || fractions;
  const values = series.flat(2).filter(Number.isFinite);
  const annotations = note ? [note] : [];
  if (!values.length) annotations.push(t.noChartData);
  const {svg,figure} = frame(title,166,series.map((_,i) => [names[i],palette[i]]),annotations.join(" "));
  const max = Math.max(1,deadline || 0,...values);
  const x = i => 54+i*372/(days.length-1);
  const y = value => 137-value/max*116;
  for (const value of [0,max]) {
    svg.append(svgNode("line",{x1:54,x2:426,y1:y(value),y2:y(value),stroke:"var(--color-hairline)"}));
    label(svg,49,y(value)+5,display(value),"end");
  }
  if (deadline !== undefined) {
    svg.append(svgNode("line",{x1:54,x2:426,y1:y(deadline),y2:y(deadline),stroke:"var(--color-chart-deadline)","stroke-dasharray":"5 4"},display(deadline)));
  }
  series.forEach((row,i) => {
    let prev = null;
    row.forEach((value,j) => {
      const col = palette[i];
      if (!dots && Number.isFinite(value) && prev !== null) {
        svg.append(svgNode("line",{x1:x(j-1),x2:x(j),y1:y(prev),y2:y(value),stroke:col,"stroke-width":2}));
      }
      for (const entry of (Array.isArray(value) ? value : [value]).filter(Number.isFinite)) {
        svg.append(svgNode("circle",{cx:x(j),cy:y(entry),r:3.4,fill:col},`${days[j]} · ${names[i]} · ${display(entry)}`));
      }
      prev = Number.isFinite(value) ? value : null;
    });
  });
  dateLabels(svg,days,158);
  appendChartTable(figure,svg,title,days,series,names,t,display);
  return figure;
}
