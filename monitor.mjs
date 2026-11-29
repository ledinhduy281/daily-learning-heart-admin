export const repo = "ledinhduy281/daily-learning-heart";
export const live = "https://ledinhduy281.github.io/daily-learning-heart/";
export const main = `https://raw.githubusercontent.com/${repo}/main/`;
export const workflows = ["daily_refresh.yml", "evidence_pipeline.yml", "pages.yml"];
export const deadlines = {lesson:"07:30", evidence:"10:00"};
export const target = 0.95;

const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone:"Asia/Ho_Chi_Minh", year:"numeric", month:"2-digit", day:"2-digit",
  hour:"2-digit", minute:"2-digit", second:"2-digit", hourCycle:"h23"
});
export function dates(now) {
  const [date, time] = clock.format(now).split(" ");
  return {date,time,utc:now.toISOString().slice(0,10)};
}
export function bundle(text, name) {
  const match = text.match(new RegExp(`(?:^|\\n)window\\.${name}\\s*=\\s*([\\s\\S]+?);?\\s*$`));
  if (!match) throw new Error("Invalid bundle");
  return JSON.parse(match[1]);
}
export function lessonFor(data, date) {
  const rotation = data?.rotation_state;
  if (rotation?.last_updated !== date) return null;
  return data.briefings?.find(row => row.date === date && row.pillar_id === rotation.today_pillar_id && !row.crawled_articles) || null;
}
export function evidenceState(data, expected) {
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data.date) || !Array.isArray(data.items) || !data.items.length ||
      !["pubmed","clinicaltrials","openfda"].every(key =>
        ["ok","unavailable"].includes(data.sources?.[key]?.status) &&
        Number.isInteger(data.sources[key].records) && data.sources[key].records >= 0)) return null;
  if (data.date !== expected) return "stale";
  return Object.values(data.sources).some(source => source.status !== "ok") ? "partial" : "ok";
}
export async function read(url, type = "json") {
  const response = await fetch(url, {cache:"no-store", signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return type === "json" ? response.json() : response.text();
}
export async function readBundle(base, file, name) {
  return bundle(await read(base + file + "?t=" + Date.now(), "text"), name);
}
export function sourceSnapshot(data, date) {
  if (!["ok","partial"].includes(evidenceState(data,date))) return null;
  return {snapshotDate:data.date,sources:Object.fromEntries(["pubmed","clinicaltrials","openfda"].map(key => {
    const {status,records} = data.sources[key];
    return [key,{status,records}];
  }))};
}
export async function runStatus(file, since, previous = {}, load = read) {
  try {
    const base = `https://api.github.com/repos/${repo}/actions`;
    const result = await load(`${base}/workflows/${file}/runs?branch=main&per_page=${since ? 100 : 1}`);
    const runs = result.workflow_runs.map(run => ({
      id:run.id, attempt:run.run_attempt, status:run.status, conclusion:run.conclusion,
      startedAt:run.run_started_at, updated:run.updated_at, url:run.html_url
    }));
    const completed = runs.filter(run => run.status === "completed" && since && run.updated >= since &&
      Number.isInteger(run.id) && Number.isInteger(run.attempt));
    for (const run of completed) {
      run.completedAt = previous[`${run.id}:${run.attempt}`]?.completedAt ?? null;
    }
    for (const run of completed.filter(run => !run.completedAt).slice(0,10)) {
      try {
        const {jobs} = await load(`${base}/runs/${run.id}/attempts/${run.attempt}/jobs?per_page=100`);
        run.completedAt = jobs.map(job => job.completed_at).filter(Boolean).sort().at(-1) ?? null;
      } catch { break; }
    }
    return {latest:runs[0] || null,runs:completed};
  } catch { return null; }
}
export function classify(observed, upstream, deployFailed) {
  if (observed === null) return "no_data";
  if (observed !== "stale") return observed;
  return ["ok","partial"].includes(upstream) && deployFailed ? "deploy_failed" : "stale";
}
export function update(history, sample, now) {
  const days = {...history.days};
  for (const [kind, deadline] of Object.entries(deadlines)) {
    const observed = sample.observedAt?.[kind] ?? now;
    const checkedAt = observed.toISOString();
    const {date,time} = dates(observed);
    const day = {...days[date]};
    const state = sample[kind];
    const slo = day[kind]?.slo || "missing";
    const current = state === "ok" || state === "partial";
    day[kind] = {
      state, slo: slo !== "missing" ? slo :
        current && time < deadline ? "met" :
        ["stale","deploy_failed"].includes(state) && time >= deadline ? "missed" : "missing"
    };
    if (!day.checkedAt || checkedAt > day.checkedAt) day.checkedAt = checkedAt;
    if (kind === "lesson") {
      if (state === "ok") day.firstLiveObservedAt ||= checkedAt;
      if (sample.quiz) Object.assign(day,sample.quiz);
    } else if (sample.sources) Object.assign(day,sample.sources);
    days[date] = day;
  }
  const lastRuns = {...history.workflows};
  for (const [name,run] of Object.entries(sample.workflows)) {
    if (run) lastRuns[name] = run;
  }
  const result = {days:Object.fromEntries(Object.entries(days).sort().slice(-30)), workflows:lastRuns};
  if (sample.workflowRuns) {
    const oldest = windowDays(now).at(-1);
    result.workflowRuns = Object.fromEntries(workflows.map(name => {
      const runs = {...history.workflowRuns?.[name]};
      for (const run of sample.workflowRuns[name] || []) runs[`${run.id}:${run.attempt}`] = run;
      return [name,Object.fromEntries(Object.entries(runs).filter(([,run]) => dates(new Date(run.updated)).date >= oldest))];
    }));
    result.workflowObservedSince = {...history.workflowObservedSince};
    for (const name of Object.keys(sample.workflowRuns)) result.workflowObservedSince[name] ||= now.toISOString();
  }
  return result;
}
export function windowDays(now) {
  const end = Date.parse(dates(now).date + "T00:00:00Z");
  return Array.from({length:30}, (_,i) => new Date(end - i*86400000).toISOString().slice(0,10));
}
export function recentSloMisses(history, now) {
  return windowDays(now).slice(0,2).reverse().flatMap(date =>
    Object.keys(deadlines).filter(kind => history.days?.[date]?.[kind]?.slo === "missed")
      .map(kind => `${date}:${kind}`));
}
export function summary(history, kind, now) {
  const counts = {met:0, missed:0, missing:0};
  for (const date of windowDays(now)) counts[history.days?.[date]?.[kind]?.slo || "missing"]++;
  const measured = counts.met + counts.missed;
  const rate = measured ? counts.met / measured : null;
  return {...counts, rate, meetsTarget:counts.missing === 0 ? rate >= target : null};
}
