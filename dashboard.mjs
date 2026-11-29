import {dates, lessonFor, live, read, readBundle, summary, windowDays, workflows} from "./monitor.mjs";
import {numericChart, publicSeries, sources, statusChart} from "./charts.mjs";

const vi = {
  heading:"Trạng thái vận hành", subtitle:"Theo dõi bài học, nguồn dữ liệu và mục tiêu xuất bản.", stats:"Số liệu sử dụng · chủ tài khoản",
  app:"Dữ liệu ứng dụng", source:"Nguồn dữ liệu", run:"GitHub Actions", slo:"Mục tiêu vận hành", note:"95% trong 30 ngày; thiếu phép đo không tính là 0 và chưa đủ để kết luận đạt mục tiêu. Không cam kết SLA.",
  history:"Lịch sử 30 ngày", date:"Ngày (giờ VN)", lesson:"Bài học", evidence:"Dữ liệu evidence", pillar:"Trụ cột", archive:"Bài trong kho", provenance:"Xuất xứ / trích đoạn",
  quizzes:"Bộ quiz lưu / hợp lệ", snapshot:"Ngày snapshot (UTC)", missing:"Thiếu dữ liệu", ok:"Hiện hành", stale:"Dữ liệu cũ", partial:"Thiếu một phần",
  deploy_failed:"Lỗi triển khai", no_data:"Không đo được", met:"Đúng hạn", missed:"Trễ hạn", checked:"Đã đo", records:"bản ghi",
  licensed_full_text:"Toàn văn có giấy phép", physician_entered:"Biên tập viên nhập", pubmed_abstract:"Tóm tắt PubMed", curated:"Biên soạn sẵn", none:"Không có trích đoạn",
  unavailable:"Không khả dụng", last:"Lần kiểm tra gần nhất", workflowsMissing:"API không khả dụng hoặc chạm giới hạn",
  pubmed_metadata:"Metadata PubMed", curated_unreviewed:"Biên soạn, chưa duyệt lâm sàng", europe:"Europe PMC / trích đoạn có giấy phép",
  gap:"Không ghi nhận trích đoạn có giấy phép", pass:"Đạt mục tiêu", fail:"Không đạt mục tiêu", incomplete:"Chưa đủ dữ liệu",
  primary_source:"Nguồn chính", teaching:"Bài giảng", excerpts:"Trích đoạn",
  overview:"Tổng quan", usage:"Sử dụng", pages:"Triển khai Pages", usageNote:"Số liệu sử dụng chỉ có trên trang riêng dành cho chủ tài khoản, nếu được cấu hình.",
  usageUnconfigured:"Trang số liệu riêng chưa được cấu hình.", noChartData:"Chưa có dữ liệu để vẽ biểu đồ.",
  appTimeline:"Trạng thái bài học và evidence", quizTrend:"Số bộ quiz theo ngày", stored:"Đã lưu", valid:"Hợp lệ",
  sourceTrend:"Số bản ghi theo ngày", sourceTimeline:"Trạng thái nguồn theo ngày", sloTimeline:"Kết quả SLO theo ngày",
  firstLive:"Lần đầu thấy bài trên Pages so với 07:30", observationNote:"Giờ VN. Đây là giờ quan sát, không phải giờ triển khai.",
  outcomes:"Kết quả lượt chạy", duration:"Thời lượng (phút)", durationNote:"Từ lúc bắt đầu đến khi job cuối kết thúc; bỏ trống nếu thiếu mốc thời gian.",
  success:"Thành công", failure:"Thất bại", other:"Khác",
  queued:"Đang xếp hàng", in_progress:"Đang chạy", completed:"Đã hoàn tất", requested:"Đã yêu cầu", waiting:"Đang chờ", pending:"Đang chờ",
  cancelled:"Đã hủy", skipped:"Đã bỏ qua", timed_out:"Quá thời gian", action_required:"Cần xử lý",
  neutral:"Trung tính", stale_run:"Đã hết hạn", startup_failure:"Không khởi động được",
  chartTable:"Xem bảng dữ liệu", chartTableHint:"Mở bảng dữ liệu dưới biểu đồ để đọc giá trị theo ngày."
};
const en = {
  heading:"Operational status", subtitle:"Monitor lessons, input sources and publication targets.", stats:"Usage metrics · owner only",
  app:"App data", source:"Input sources", run:"GitHub Actions", slo:"Service objectives", note:"95% over 30 days; missing observations are not zero and prevent an overall pass. No SLA commitment.",
  history:"30-day history", date:"Date (Vietnam time)", lesson:"Lesson", evidence:"Evidence", pillar:"Pillar", archive:"Archive lessons", provenance:"Provenance / excerpts",
  quizzes:"Stored / valid quiz sets", snapshot:"Snapshot date (UTC)", missing:"Missing data", ok:"Current", stale:"Stale", partial:"Partial",
  deploy_failed:"Deploy failed", no_data:"No observation", met:"On time", missed:"Missed", checked:"Observed", records:"records",
  licensed_full_text:"Licensed full text", physician_entered:"Editor-entered", pubmed_abstract:"PubMed abstract", curated:"Curated", none:"No excerpts",
  unavailable:"Unavailable", last:"Last observation", workflowsMissing:"API unavailable or rate-limited",
  pubmed_metadata:"PubMed metadata", curated_unreviewed:"Curated, not clinically reviewed", europe:"Europe PMC / licensed excerpts",
  gap:"No licensed excerpt recorded", pass:"Target met", fail:"Target missed", incomplete:"Insufficient observations",
  primary_source:"Primary source", teaching:"Teaching", excerpts:"Excerpts",
  overview:"Overview", usage:"Usage", pages:"Pages deployment", usageNote:"Usage metrics are only available on the private owner-only page, once configured.",
  usageUnconfigured:"The private metrics page is not configured.", noChartData:"No observations to plot yet.",
  appTimeline:"Lesson and evidence status", quizTrend:"Daily quiz sets", stored:"Stored", valid:"Valid",
  sourceTrend:"Daily record counts", sourceTimeline:"Daily source status", sloTimeline:"Daily SLO results",
  firstLive:"First seen on Pages vs. 07:30", observationNote:"Vietnam time. Observation time is not the deployment time.",
  outcomes:"Run outcomes", duration:"Duration (minutes)", durationNote:"From run start to the last job completion; missing timestamps are not plotted.",
  success:"Success", failure:"Failure", other:"Other",
  queued:"Queued", in_progress:"In progress", completed:"Completed", requested:"Requested", waiting:"Waiting", pending:"Pending",
  cancelled:"Cancelled", skipped:"Skipped", timed_out:"Timed out", action_required:"Action required",
  neutral:"Neutral", stale_run:"Expired", startup_failure:"Startup failure",
  chartTable:"View data table", chartTableHint:"Open the data table below for values by date."
};
const $ = id => document.getElementById(id);
let lang = "vi";
let data = {}, quiz = {}, evidence = {}, history = {}, valid = null, active = null, sets = [];
const fallback = promise => promise.catch(() => null);
const placeholder = "—";
const tabs = {overview:"overview",app:"app",sources:"source",workflows:"run",slo:"slo",usage:"usage"};
const tabLinks = [...$("tabs").querySelectorAll("a")];
const labels = ["lesson","evidence"];
const statsConfigured = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(window.ADMIN_STATS_URL);
function route() {
  const hash = location.hash.slice(1);
  const activeTab = Object.hasOwn(tabs,hash) ? hash : "overview";
  for (const link of tabLinks) {
    const id = link.hash.slice(1);
    $(id).hidden = id !== activeTab;
    if (id === activeTab) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
}
function rows(el, entries) {
  el.replaceChildren(...entries.map(([key,value]) => {
    const item = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = key;
    dd.append(value ?? placeholder);
    item.append(dt,dd);
    return item;
  }));
}
function runLink(file, run, t) {
  if (!run) return t.workflowsMissing;
  const link = document.createElement("a");
  link.href = `https://github.com/ledinhduy281/daily-learning-heart/actions/workflows/${file}`;
  const state = run.conclusion || run.status;
  const key = state === "stale" ? "stale_run" : state;
  link.textContent = `${Object.hasOwn(t,key) ? t[key] : t.other} · ${new Date(run.updated).toLocaleString(lang,{timeZone:"Asia/Ho_Chi_Minh"})}`;
  return link;
}
function renderCharts(t, now) {
  const chart = publicSeries(history,now);
  const names = labels.map(key => t[key]);
  const status = (title, series, names, keys) => statusChart(title,chart.days,series,names,t,keys);
  const numeric = (title, series, names, options) => numericChart(title,chart.days,series,names,t,options);
  $("overview-charts").replaceChildren(status(t.appTimeline,[chart.lessonState,chart.evidenceState],names,
    ["ok","stale","partial","deploy_failed","no_data"]));
  $("app-charts").replaceChildren(numeric(t.quizTrend,chart.quizzes,[t.stored,t.valid]));
  $("sources-charts").replaceChildren(
    numeric(t.sourceTrend,chart.sourceCounts,Object.values(sources)),
    status(t.sourceTimeline,chart.sourceStates,Object.values(sources),["ok","unavailable","no_data"]));
  $("workflows-charts").replaceChildren(...workflows.flatMap((file,i) => {
    const {outcomes,durations} = chart.runs[i];
    return [
      numeric(`${file} · ${t.outcomes}`,["success","failure","other"].map(key => outcomes.map(day => day?.[key] ?? null)),
        [t.success,t.failure,t.other]),
      numeric(`${file} · ${t.duration}`,[durations],[t.duration],{dots:true,note:t.durationNote})
    ];
  }));
  $("slo-charts").replaceChildren(
    status(t.sloTimeline,[chart.lessonSlo,chart.evidenceSlo],names,["met","missed","missing"]),
    numeric(t.firstLive,[chart.firstLive],[t.lesson],{deadline:450,note:t.observationNote,format:value => {
      const min = Math.floor(value);
      return [Math.floor(min/60),min%60].map(n => String(n).padStart(2,"0")).join(":");
    }}));
}
function render() {
  const t = lang === "vi" ? vi : en;
  document.documentElement.lang = lang;
  for (const [id,key] of Object.entries({heading:"heading",subtitle:"subtitle",stats:"stats","overview-title":"overview","app-title":"app","source-title":"source","run-title":"run","slo-title":"slo","slo-note":"note","usage-title":"usage","usage-note":"usageNote","usage-unconfigured":"usageUnconfigured","history-title":"history","date-title":"date","lesson-title":"lesson","evidence-title":"evidence"})) {
    $(id).textContent = t[key];
  }
  $("tabs").setAttribute("aria-label",t.heading);
  tabLinks.forEach(link => { link.textContent = t[tabs[link.hash.slice(1)]]; });
  $("language").textContent = lang === "vi" ? "English" : "Tiếng Việt";
  const now = new Date();
  const date = dates(now).date;
  const p = active?.lesson_provenance;
  rows($("overview-data"),[
    [t.lesson,active ? t.ok : t[history.days?.[date]?.lesson?.state] || t.missing],
    [t.evidence,t[history.days?.[date]?.evidence?.state] || t.missing],
    [t.pages,runLink("pages.yml",history.workflows?.["pages.yml"],t)],
    [t.slo,labels.map(kind => {
      const s = summary(history,kind,now);
      return `${t[kind]}: ${s.meetsTarget === null ? t.incomplete : s.meetsTarget ? t.pass : t.fail}`;
    }).join(" · ")]
  ]);
  rows($("app-data"),[
    [t.lesson,active?.[`title_${lang}`] || active?.id || t.missing],
    [t.pillar,active?.[`pillar_${lang}`] || active?.pillar_name || active?.pillar_id],
    [t.archive, data?.briefings?.length],
    [t.provenance,p ? Object.entries(p).map(([key,source]) => {
      const label = typeof source === "string" ? source : source?.method;
      return `${t[key] || key}: ${t[label] || label || placeholder}`;
    }).join(" · ") : t.missing],
    [t.quizzes,active && quiz ? `${sets.length} / ${valid ?? placeholder}` : t.missing]
  ]);
  rows($("source-data"),[
    [t.snapshot,evidence?.date || t.missing],
    ...Object.entries(sources).map(([key,label]) => {
      const source = evidence?.sources?.[key];
      return [label,source ? `${t[source.status]} · ${source.records} ${t.records}` : t.missing];
    }),
    [t.europe,active ? (active.guideline_evolution?.current_guideline?.licensed_recommendation ||
      Object.keys(active.supporting_evidence?.licensed_excerpts || {}).length ? t.licensed_full_text : t.gap) : t.missing]
  ]);
  rows($("run-data"),workflows.map(file => [file,runLink(file,history.workflows?.[file],t)]));
  rows($("slo-data"),[...["lesson","evidence"].map(kind => {
    const s = summary(history,kind,now);
    const time = kind === "lesson" ? "07:30" : "10:00";
    const rate = s.rate === null ? placeholder : (s.rate * 100).toLocaleString(lang,{maximumFractionDigits:1}) + "%";
    const verdict = s.meetsTarget === null ? t.incomplete : s.meetsTarget ? t.pass : t.fail;
    return [`${t[kind]} < ${time}`,`${rate} · ${t.checked} ${s.met+s.missed}/30 · ${t.missed}: ${s.missed} · ${verdict}`];
  }),[t.last,history.days?.[date]?.checkedAt ? new Date(history.days[date].checkedAt).toLocaleString(lang,{timeZone:"Asia/Ho_Chi_Minh"}) : t.missing]]);
  const cell = (tag,value) => Object.assign(document.createElement(tag),{textContent:value});
  $("history").replaceChildren(...windowDays(now).map(day => {
    const tr = document.createElement("tr");
    tr.append(cell("th",day));
    for (const key of ["lesson","evidence"]) {
      const record = history.days?.[day]?.[key];
      tr.append(cell("td",record ? `${t[record.slo]} · ${t[record.state]}` : t.missing));
    }
    return tr;
  }));
  renderCharts(t,now);
}
if (statsConfigured) {
  $("stats").href = window.ADMIN_STATS_URL;
  $("stats").hidden = false;
}
$("usage-unconfigured").hidden = statsConfigured;
$("language").addEventListener("click", () => { lang = lang === "en" ? "vi" : "en"; render(); });
window.addEventListener("hashchange",route);
route();
const frame = $("validator");
const submit = () => {
  if (active) frame.contentWindow.postMessage({type:"validate", lesson:active, sets},"*");
};
frame.addEventListener("load",submit);
window.addEventListener("message", event => {
  if (event.source !== frame.contentWindow || event.origin !== "null") return;
  if (event.data?.type === "ready") submit();
  if (event.data?.type === "count" && Number.isInteger(event.data.count)) { valid = event.data.count; render(); }
});
render();
[data,quiz,evidence,history] = await Promise.all([
  fallback(readBundle(live,"data/briefings.js","EBM_BRIEFINGS_DATA")),
  fallback(readBundle(live,"data/quiz_sets.js","EBM_QUIZ_SETS")),
  fallback(read(live+"data/pipeline/briefing.json")),
  fallback(read("history.json"))
]);
history ||= {};
active = lessonFor(data,dates(new Date()).date);
const stored = quiz?.sets?.[active?.id];
sets = Array.isArray(stored) ? stored : [];
if (quiz && !sets.length) valid = 0;
render();
submit();
