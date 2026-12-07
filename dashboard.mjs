import {dates, summary, windowDays, workflows} from "./monitor.mjs";
import {numericChart, publicSeries, sources, statusChart, usageSeries} from "./charts.mjs";
import {supabaseUrl, supabasePublishableKey} from "./config.mjs";
import {createPkce, readCallback, readEmailCode, readEmailCodeDigit, resultCsv, usageClient} from "./usage-client.mjs";

const vi = {
  heading:"Quản trị", subtitle:"Theo dõi bài học, nguồn dữ liệu và mục tiêu xuất bản.",
  login:"Đăng nhập", loginIntro:"Chỉ chủ tài khoản được phép truy cập. Nhập email để nhận mã đăng nhập.",
  emailStep:"Bước 1 / 2", codeStep:"Bước 2 / 2", codeTitle:"Nhập mã đăng nhập",
  codeIntro:"Nhập hoặc dán mã 6 chữ số từ email mới nhất.", digit:index => `Chữ số ${index} / 6`,
  email:"Email", send:"Gửi mã", resend:"Gửi lại mã", wait:seconds => `Gửi lại sau ${seconds} giây`,
  changeEmail:"Đổi email", code:"Mã 6 chữ số", verify:"Xác nhận mã", signOut:"Đăng xuất", light:"Giao diện sáng", dark:"Giao diện tối",
  unconfigured:"Trang quản trị chưa được cấu hình.", checking:"Đang xử lý…",
  linkSent:"Nếu email được phép đăng nhập, hãy kiểm tra hộp thư. Bạn có thể nhập mã hoặc mở liên kết trong cùng trình duyệt.",
  sendError:"Không gửi được mã. Vui lòng thử lại sau.",
  sendLimited:"Vui lòng đợi trước khi yêu cầu mã mới.",
  codeError:"Không xác nhận được mã. Kiểm tra mã mới nhất hoặc yêu cầu gửi lại.",
  loginError:"Không thể mở trang quản trị. Hãy dùng tài khoản chủ sở hữu và yêu cầu mã mới nếu cần.",
  noSnapshot:"Chưa có bản ghi trạng thái.", usageError:"Không tải được số liệu sử dụng.",
  active:"Trình duyệt hoạt động", cohort:"Trình duyệt mới và quay lại theo ngày", fresh:"Mới", returning:"Quay lại",
  app:"Dữ liệu ứng dụng", source:"Nguồn dữ liệu", run:"GitHub Actions", slo:"Mục tiêu vận hành", note:"95% trong 30 ngày; thiếu phép đo không tính là 0 và chưa đủ để kết luận đạt mục tiêu. Không cam kết SLA.",
  history:"Lịch sử 30 ngày", date:"Ngày (giờ VN)", lesson:"Bài học", evidence:"Dữ liệu evidence", pillar:"Trụ cột", archive:"Bài trong kho", provenance:"Xuất xứ / trích đoạn",
  quizzes:"Bộ quiz lưu / hợp lệ", snapshot:"Ngày snapshot (UTC)", missing:"Thiếu dữ liệu", ok:"Hiện hành", stale:"Dữ liệu cũ", partial:"Thiếu một phần",
  deploy_failed:"Lỗi triển khai", no_data:"Không đo được", met:"Đúng hạn", missed:"Trễ hạn", checked:"Đã đo", records:"bản ghi",
  licensed_full_text:"Toàn văn có giấy phép", physician_entered:"Biên tập viên nhập", pubmed_abstract:"Tóm tắt PubMed", curated:"Biên soạn sẵn", none:"Không có trích đoạn",
  unavailable:"Không khả dụng", last:"Lần kiểm tra gần nhất", workflowsMissing:"API không khả dụng hoặc chạm giới hạn",
  pubmed_metadata:"Metadata PubMed", curated_unreviewed:"Biên soạn, chưa duyệt lâm sàng", europe:"Europe PMC / trích đoạn có giấy phép",
  gap:"Không ghi nhận trích đoạn có giấy phép", pass:"Đạt mục tiêu", fail:"Không đạt mục tiêu", incomplete:"Chưa đủ dữ liệu",
  primary_source:"Nguồn chính", teaching:"Bài giảng", excerpts:"Trích đoạn",
  overview:"Tổng quan", usage:"Sử dụng", pages:"Triển khai Pages", usageNote:"Số liệu đếm trình duyệt trực tuyến, không phải số người.",
  noChartData:"Chưa có dữ liệu để vẽ biểu đồ.",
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
  heading:"Admin", subtitle:"Monitor lessons, input sources and publication targets.",
  login:"Sign in", loginIntro:"Owner access only. Enter your email to receive a sign-in code.",
  emailStep:"Step 1 / 2", codeStep:"Step 2 / 2", codeTitle:"Enter your sign-in code",
  codeIntro:"Enter or paste the six-digit code from the latest email.", digit:index => `Digit ${index} of 6`,
  email:"Email", send:"Send code", resend:"Resend code", wait:seconds => `Send again in ${seconds}s`,
  changeEmail:"Change email", code:"6-digit code", verify:"Verify code", signOut:"Sign out", light:"Light theme", dark:"Dark theme",
  unconfigured:"The admin site is not configured.", checking:"Working…",
  linkSent:"If the address is eligible to sign in, check your inbox. Enter the code or open the link in this browser.",
  sendError:"Could not send the code. Please try again later.",
  sendLimited:"Please wait before requesting another code.",
  codeError:"Could not verify the code. Check the latest code or request a new one.",
  loginError:"Could not open the dashboard. Use the owner account and request a new code if needed.",
  noSnapshot:"No status snapshot has been collected yet.", usageError:"Could not load usage metrics.",
  active:"Active browsers", cohort:"New and returning browsers by day", fresh:"New", returning:"Returning",
  app:"App data", source:"Input sources", run:"GitHub Actions", slo:"Service objectives", note:"95% over 30 days; missing observations are not zero and prevent an overall pass. No SLA commitment.",
  history:"30-day history", date:"Date (Vietnam time)", lesson:"Lesson", evidence:"Evidence", pillar:"Pillar", archive:"Archive lessons", provenance:"Provenance / excerpts",
  quizzes:"Stored / valid quiz sets", snapshot:"Snapshot date (UTC)", missing:"Missing data", ok:"Current", stale:"Stale", partial:"Partial",
  deploy_failed:"Deploy failed", no_data:"No observation", met:"On time", missed:"Missed", checked:"Observed", records:"records",
  licensed_full_text:"Licensed full text", physician_entered:"Editor-entered", pubmed_abstract:"PubMed abstract", curated:"Curated", none:"No excerpts",
  unavailable:"Unavailable", last:"Last observation", workflowsMissing:"API unavailable or rate-limited",
  pubmed_metadata:"PubMed metadata", curated_unreviewed:"Curated, not clinically reviewed", europe:"Europe PMC / licensed excerpts",
  gap:"No licensed excerpt recorded", pass:"Target met", fail:"Target missed", incomplete:"Insufficient observations",
  primary_source:"Primary source", teaching:"Teaching", excerpts:"Excerpts",
  overview:"Overview", usage:"Usage", pages:"Pages deployment", usageNote:"Metrics count online browsers, not people.",
  noChartData:"No observations to plot yet.",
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
const codeBoxes = [...$("verify-code").querySelectorAll("input")];
const rawCopy = {
  vi:{title:"Dữ liệu thô",table:"Bảng",prev:"Trang trước",next:"Trang sau",csv:"Tải CSV trang này",json:"Tải JSON trang này",
    sql:"Truy vấn SQL",label:"Câu lệnh SQL",run:"Chạy",help:"Chỉ SELECT trên các bảng trong danh sách. Hỗ trợ CTE, JOIN, GROUP BY, hàm cửa sổ và truy vấn con. Tối đa 1.000 dòng.",
    empty:"Không có dòng nào.",loading:"Đang tải…",failed:"Không tải được dữ liệu.",invalid:"Truy vấn không hợp lệ hoặc dùng cú pháp chưa hỗ trợ.",
    timeout:"Truy vấn quá thời gian.",truncated:"Đang hiển thị 1.000 dòng đầu tiên.",page:n => `Trang ${n}`,count:n => `${n} dòng`},
  en:{title:"Raw data",table:"Table",prev:"Previous page",next:"Next page",csv:"Download this page as CSV",json:"Download this page as JSON",
    sql:"SQL console",label:"SQL statement",run:"Run",help:"SELECT only on the tables in the picker. Supports CTEs, JOIN, GROUP BY, window functions, and subqueries. Up to 1,000 rows.",
    empty:"No rows.",loading:"Loading…",failed:"Could not load data.",invalid:"Invalid query or unsupported SQL syntax.",
    timeout:"The query timed out.",truncated:"Showing the first 1,000 rows.",page:n => `Page ${n}`,count:n => `${n} rows`}
};
const client = usageClient(supabaseUrl,supabasePublishableKey);
const sessionKey = `dlh-usage-session:${supabaseUrl}`;
const verifierKey = `dlh-usage-verifier:${supabaseUrl}`;
const routeKey = `dlh-admin-return:${supabaseUrl}`;
const langKey = "dlh-usage-language";
const themeKey = "dlh-admin-theme";
const redirect = new URL("usage.html",location.href).href;
const callback = readCallback(location.href);
if (callback.url !== location.href) window.history.replaceState(null,"",callback.url);
let lang = (new URLSearchParams(location.search).get("lang") ?? localStorage.getItem(langKey)) === "en" ? "en" : "vi";
let dark = (localStorage.getItem(themeKey) ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
let history = null, totals = null, session = null, refreshTimer, busy = false, message = "";
let pendingOtp = null, resendAt = 0, resendTimer;
const placeholder = "—";
const tabs = {overview:"overview",app:"app",sources:"source",workflows:"run",slo:"slo",usage:"usage",feedback:"feedback",behavior:"behavior",raw:"raw"};
const tabLinks = [...$("tabs").querySelectorAll("a")];
const labels = ["lesson","evidence"];
const defaultTab = location.pathname.endsWith("/usage.html") ? "usage" : "overview";
const selectedTab = () => Object.hasOwn(tabs,location.hash.slice(1)) ? location.hash.slice(1) : defaultTab;
const rawColumns = {admin_history:["id","snapshot"],usage_pings:["browser_id","day","first_seen"],
  lesson_votes:["browser_id","lesson_id","vote","updated_at"],
  feedback_reports:["id","browser_id","lesson_id","reason","message","lang","created_at","status"],
  usage_events:["id","browser_id","day","event","lesson_id","pillar","tab","value","created_at"]};
const rawTables = $("raw-table");
const sqlInput = $("sql-input");
const sqlExample = "select browser_id, day, first_seen from usage_pings order by day desc limit 50;";
let rawPage = null, rawOffset = 0, rawError = "", rawPending = false, pageVersion = 0;
let sqlResult = null, sqlError = "", sqlPending = false, sqlVersion = 0;
sqlInput.value = sqlExample;
const engagementCopy = {
  vi: {
    feedback:"Phản hồi", behavior:"Hành vi", inbox:"Hộp thư góp ý", status:"Trạng thái", reason:"Lý do", all:"Tất cả",
    new:"Mới", read:"Đã đọc", done:"Đã xử lý", markRead:"Đánh dấu đã đọc", markDone:"Đánh dấu đã xử lý",
    accuracy:"Sai lệch số liệu / Guideline", coverage:"Thiếu phiên bản đối chiếu", display:"Hiển thị / Dịch thuật", product:"Cải tiến sản phẩm",
    likes:"Thích", dislikes:"Không thích", net:"Chênh lệch", ratio:"Tỷ lệ thích", lesson:"Bài học", votes:"Bình chọn theo bài",
    trend:"Lượt bình chọn mới theo ngày", voteNote:"Đếm lượt thêm hoặc đổi phiếu, không trừ lượt bỏ phiếu.",
    events:"Sự kiện theo ngày", top:"Bài được mở nhiều nhất", opens:"Lượt mở", today:"Mở bài hôm nay", archive:"Mở bài cũ",
    home:"Mở tab Trang chủ", quizTab:"Mở tab Quiz", quizOpen:"Quiz: mở", quizAnswer:"Quiz: trả lời câu đầu", quizDone:"Quiz: hoàn thành",
    quizAccuracy:"Tỷ lệ trả lời đúng", chatOpen:"Mở chat", chatQuestion:"Gửi câu hỏi", search:"Tìm trong kho bài",
    english:"Chuyển sang tiếng Anh", dark:"Chuyển sang tối",
    note:"30 ngày theo giờ Việt Nam. Phễu đếm từng cặp trình duyệt–bài; tỷ lệ ngôn ngữ và giao diện tính trên lượt chuyển, không phải số người."
  },
  en: {
    feedback:"Feedback", behavior:"Behavior", inbox:"Feedback inbox", status:"Status", reason:"Reason", all:"All",
    new:"New", read:"Read", done:"Done", markRead:"Mark read", markDone:"Mark done",
    accuracy:"Data / guideline accuracy", coverage:"Missing comparison", display:"Display / translation", product:"Product improvement",
    likes:"Like", dislikes:"Dislike", net:"Net", ratio:"Like share", lesson:"Lesson", votes:"Votes by lesson",
    trend:"New vote activity by day", voteNote:"Counts votes added or changed, without subtracting removals.",
    events:"Events by day", top:"Top lessons opened", opens:"Opens", today:"Today's lesson opens", archive:"Archive lesson opens",
    home:"Home tab opens", quizTab:"Quiz tab opens", quizOpen:"Quiz: opened", quizAnswer:"Quiz: first answer", quizDone:"Quiz: completed",
    quizAccuracy:"Answer accuracy", chatOpen:"Chat opens", chatQuestion:"Chat questions", search:"Archive searches",
    english:"Switched to English", dark:"Switched to dark",
    note:"30 days in Vietnam time. The funnel counts browser–lesson pairs; language and theme shares are based on switches, not people."
  }
};
const reportFilters = {status:["new","read","done"],reason:["accuracy","coverage","display","product"]};
const engagement = {feedback:{},behavior:{},reports:{}};
let reportsOffset = 0, statusPending = false;

function drawResult(id, columns, data) {
  const area = $(id);
  area.hidden = !data?.length;
  area.replaceChildren();
  if (area.hidden) return;
  const table = document.createElement("table");
  const header = table.createTHead().insertRow();
  for (const name of columns) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = name;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const record of data) {
    const row = body.insertRow();
    for (const column of columns) {
      const value = record[column];
      row.insertCell().textContent = value == null ? "—" : typeof value === "object" ? JSON.stringify(value,null,2) : String(value);
    }
  }
  area.append(table);
}
function renderEngagement() {
  const t = engagementCopy[lang], charts = lang === "vi" ? vi : en, copy = rawCopy[lang];
  const n = new Intl.NumberFormat(lang);
  const integer = value => n.format(value ?? 0);
  const ratio = (part,total) => total ? new Intl.NumberFormat(lang,{style:"percent",maximumFractionDigits:1}).format(part/total) : placeholder;
  const table = (id,headers,values) => drawResult(id,headers,values?.map(row => Object.fromEntries(headers.map((key,i) => [key,row[i]]))));
  const drawChart = (id,title,daily,keys,names,note) => {
    $(id).replaceChildren(...(daily?.length > 1 ? [numericChart(title,daily.map(r => r.day),
      keys.map(key => daily.map(r => r[key])),names,charts,{format:integer,note})] : []));
  };
  for (const [id,key] of Object.entries({"feedback-title":"feedback","behavior-title":"behavior","behavior-note":"note",
    "feedback-lessons-title":"votes","reports-title":"inbox","behavior-lessons-title":"top",
    "reports-status-label":"status","reports-reason-label":"reason"})) $(id).textContent = t[key];
  for (const [key,options] of Object.entries(reportFilters)) {
    const select = $(`reports-${key}`), selected = select.value;
    select.replaceChildren(...["",...options].map(value => new Option(t[value || "all"],value)));
    select.value = selected;
  }
  for (const [key,state] of Object.entries(engagement)) $(`${key}-message`).textContent = state.error ? copy[state.error] :
    state.pending ? copy.loading : state.data && key === "reports" ?
      `${copy.page(reportsOffset/50+1)} · ${state.data.rows.length ? copy.count(state.data.rows.length) : copy.empty}` : "";
  const feedback = engagement.feedback.data;
  rows($("feedback-totals"),feedback ? [[t.likes,integer(feedback.totals.likes)],[t.dislikes,integer(feedback.totals.dislikes)]] : []);
  drawChart("feedback-charts",t.trend,feedback?.daily,["likes","dislikes"],[t.likes,t.dislikes],t.voteNote);
  table("feedback-lessons",[t.lesson,t.likes,t.dislikes,t.net,t.ratio],feedback?.lessons.map(r =>
    [r.lesson_id,integer(r.likes),integer(r.dislikes),integer(r.likes-r.dislikes),ratio(r.likes,r.likes+r.dislikes)]));
  const behavior = engagement.behavior.data;
  drawChart("behavior-charts",t.events,behavior?.daily,["count"],[t.events]);
  table("behavior-lessons",[t.lesson,t.opens],behavior?.lessons.map(r => [r.lesson_id,integer(r.count)]));
  const count = (event, value, tab) => (behavior?.breakdown || []).reduce((sum,r) => sum +
    (r.event === event && (value === undefined || r.value === value) && (!tab || r.tab === tab) ? r.count : 0),0);
  rows($("behavior-totals"),behavior ? [
    [t.today,integer(count("lesson_open",1))],[t.archive,integer(count("lesson_open",0))],
    [t.home,integer(count("tab_open",undefined,"home"))],[t.quizTab,integer(count("tab_open",undefined,"quiz"))],
    [t.quizOpen,integer(behavior.quiz.opened)],[t.quizAnswer,integer(behavior.quiz.answered)],[t.quizDone,integer(behavior.quiz.completed)],
    [t.quizAccuracy,ratio(count("quiz_answer",1),count("quiz_answer"))],[t.chatOpen,integer(count("chat_open"))],
    [t.chatQuestion,integer(count("chat_question"))],[t.search,integer(count("search"))],
    [t.english,ratio(count("lang_switch",1),count("lang_switch"))],[t.dark,ratio(count("dark_mode",1),count("dark_mode"))]
  ] : []);
  const reports = engagement.reports;
  $("reports-prev").textContent = copy.prev;
  $("reports-next").textContent = copy.next;
  $("reports-prev").disabled = statusPending || reports.pending || reportsOffset === 0;
  $("reports-next").disabled = statusPending || reports.pending || !reports.data?.more;
  for (const key of Object.keys(reportFilters)) $(`reports-${key}`).disabled = statusPending;
  $("reports-list").replaceChildren(...(reports.data?.rows || []).map(report => {
    const card = Object.assign(document.createElement("article"),{className:"evidence-feed-item"});
    const heading = Object.assign(document.createElement("h4"),{className:"evidence-feed-title",textContent:t[report.reason]});
    const timestamp = new Intl.DateTimeFormat(lang,{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Ho_Chi_Minh"});
    const metadata = Object.assign(document.createElement("div"),{className:"evidence-feed-meta"});
    const status = Object.assign(document.createElement("span"),{className:"evidence-feed-pill",textContent:t[report.status]});
    metadata.append(status,`${report.lesson_id} · ${timestamp.format(new Date(report.created_at))} (VN) · ${report.lang.toUpperCase()}`);
    const message = Object.assign(document.createElement("p"),{className:"report-message",textContent:report.message});
    const actions = Object.assign(document.createElement("div"),{className:"evidence-feed-actions"});
    for (const [value,key] of [["read","markRead"],["done","markDone"]]) {
      if (report.status === value || report.status === "done") continue;
      const button = Object.assign(document.createElement("button"),{className:"btn btn-secondary-outline",type:"button",textContent:t[key],disabled:statusPending || reports.pending});
      button.addEventListener("click",() => void updateReport(report.id,value));
      actions.append(button);
    }
    card.append(heading,metadata,message);
    if (actions.childElementCount) card.append(actions);
    return card;
  }));
}
async function loadEngagement(key, offset = 0) {
  if (!session) return;
  const state = engagement[key] = {pending:true};
  if (key === "reports") reportsOffset = offset;
  renderEngagement();
  try {
    const token = session.accessToken;
    state.data = key === "reports" ? await client.feedbackPage(token,$("reports-status").value,$("reports-reason").value,offset)
      : await client[`${key}Summary`](token);
  } catch (error) {
    state.error = dataError(error);
  } finally {
    state.pending = false;
    if (state === engagement[key]) renderEngagement();
  }
}
async function updateReport(id, status) {
  if (!session || statusPending) return;
  const signedIn = session;
  statusPending = true;
  renderEngagement();
  try {
    await client.setFeedbackStatus(signedIn.accessToken,id,status);
    if (session === signedIn) {
      if (rawTables.value === "feedback_reports") {
        pageVersion++;
        rawPage = null;
        rawPending = false;
        rawError = "";
        if (selectedTab() === "raw") void loadRaw(rawOffset);
        else renderRaw();
      }
      await loadEngagement("reports",reportsOffset);
    }
  } catch (error) {
    if (session === signedIn) engagement.reports.error = dataError(error);
  } finally {
    if (session === signedIn) {
      statusPending = false;
      renderEngagement();
    }
  }
}
for (const key of Object.keys(reportFilters)) $(`reports-${key}`).addEventListener("change",() => void loadEngagement("reports"));
$("reports-prev").addEventListener("click",() => void loadEngagement("reports",reportsOffset-50));
$("reports-next").addEventListener("click",() => void loadEngagement("reports",reportsOffset+50));
function renderRaw() {
  const t = rawCopy[lang];
  for (const [id,key] of Object.entries({"raw-title":"title","raw-table-label":"table","raw-prev":"prev","raw-next":"next",
    "raw-csv":"csv","raw-json":"json","sql-title":"sql","sql-label":"label","sql-run":"run","sql-help":"help"})) $(id).textContent = t[key];
  $("raw-prev").disabled = rawPending || rawOffset === 0;
  $("raw-next").disabled = rawPending || !rawPage?.more;
  $("raw-csv").disabled = $("raw-json").disabled = rawPending || !rawPage?.rows.length;
  $("sql-run").disabled = sqlPending;
  $("raw-message").textContent = rawPending ? t.loading : rawError ? t[rawError] : rawPage ?
    `${t.page(rawOffset/50+1)} · ${rawPage.rows.length ? t.count(rawPage.rows.length) : t.empty}` : "";
  $("sql-message").textContent = sqlPending ? t.loading : sqlError ? t[sqlError] : sqlResult ?
    sqlResult.truncated ? t.truncated : sqlResult.rows.length ? t.count(sqlResult.rows.length) : t.empty : "";
  drawResult("raw-result",rawColumns[rawTables.value],rawPage?.rows);
  drawResult("sql-result",sqlResult?.columns,sqlResult?.rows);
}
function dataError(error, query = false) {
  if (error.code === "22023" || (query && /^(22|42)/.test(error.code ?? ""))) return "invalid";
  if (error.code === "57014" || error.name === "TimeoutError") return "timeout";
  return "failed";
}
async function loadRaw(offset = 0) {
  if (!session) return;
  const version = ++pageVersion;
  rawPending = true;
  rawError = "";
  rawPage = null;
  rawOffset = offset;
  renderRaw();
  try {
    const page = await client.rawPage(session.accessToken,rawTables.value,offset);
    if (version === pageVersion) rawPage = page;
  } catch (error) {
    if (version === pageVersion) rawError = dataError(error);
  } finally {
    if (version === pageVersion) {
      rawPending = false;
      renderRaw();
    }
  }
}
function downloadRaw(format) {
  if (!session || !rawPage?.rows.length) return;
  const csv = format === "csv";
  const content = csv ? resultCsv(rawColumns[rawTables.value],rawPage.rows) : JSON.stringify(rawPage.rows,null,2);
  const url = URL.createObjectURL(new Blob([content],{type:csv ? "text/csv;charset=utf-8" : "application/json"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${rawTables.value}-${rawOffset/50+1}.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
rawTables.addEventListener("change",() => loadRaw());
$("raw-prev").addEventListener("click",() => loadRaw(rawOffset - 50));
$("raw-next").addEventListener("click",() => loadRaw(rawOffset + 50));
$("raw-csv").addEventListener("click",() => downloadRaw("csv"));
$("raw-json").addEventListener("click",() => downloadRaw("json"));
$("sql-form").addEventListener("submit",async event => {
  event.preventDefault();
  if (!session || sqlPending) return;
  const version = ++sqlVersion;
  sqlPending = true;
  sqlResult = null;
  sqlError = "";
  renderRaw();
  try {
    const result = await client.query(session.accessToken,sqlInput.value);
    if (version === sqlVersion) sqlResult = result;
  } catch (error) {
    if (version === sqlVersion) sqlError = dataError(error,true);
  } finally {
    if (version === sqlVersion) {
      sqlPending = false;
      renderRaw();
    }
  }
});
function route() {
  const activeTab = selectedTab();
  for (const link of tabLinks) {
    const id = link.hash.slice(1);
    $(id).hidden = id !== activeTab;
    link.classList.toggle("active",id === activeTab);
    if (id === activeTab) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
  if (activeTab === "raw" && session && !rawPage && !rawPending) void loadRaw(rawOffset);
  if (session && (activeTab === "feedback" || activeTab === "behavior")) {
    for (const key of activeTab === "feedback" ? ["feedback","reports"] : ["behavior"]) {
      if (!engagement[key].data && !engagement[key].pending) void loadEngagement(key);
    }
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
function renderCharts(t, now, history) {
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
function renderSendButton() {
  const t = lang === "vi" ? vi : en;
  const seconds = Math.max(0,Math.ceil((resendAt-Date.now())/1000));
  $("send-link").disabled = busy || seconds > 0;
  $("send-link").textContent = seconds > 0 ? t.wait(seconds) : pendingOtp ? t.resend : t.send;
  if (!seconds) clearInterval(resendTimer);
}
function startResendCooldown() {
  resendAt = Date.now()+60_000;
  clearInterval(resendTimer);
  resendTimer = setInterval(renderSendButton,1000);
}
function render() {
  const t = lang === "vi" ? vi : en;
  document.documentElement.lang = lang;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.title = `${t.heading} · Daily Learning Heart`;
  $("heading").textContent = t.heading;
  $("subtitle").textContent = session ? t.subtitle : "";
  $("language").textContent = lang === "vi" ? "English" : "Tiếng Việt";
  $("theme").textContent = dark ? t.light : t.dark;
  $("sign-out").textContent = t.signOut;
  $("sign-out").hidden = !session;
  $("sign-out").disabled = busy;
  $("login").hidden = Boolean(session);
  $("dashboard").hidden = !session;
  $("request-link").hidden = !client;
  $("verify-code").hidden = !pendingOtp;
  $("email").readOnly = Boolean(pendingOtp);
  $("email").disabled = busy;
  codeBoxes.forEach((box,index) => {
    box.disabled = busy;
    box.setAttribute("aria-label",t.digit(index+1));
  });
  $("submit-code").disabled = busy;
  $("change-email").hidden = !pendingOtp;
  $("change-email").disabled = busy;
  $("login-step").textContent = pendingOtp ? t.codeStep : t.emailStep;
  $("login-title").textContent = pendingOtp ? t.codeTitle : t.login;
  $("login-intro").textContent = pendingOtp ? t.codeIntro : t.loginIntro;
  $("email-label").textContent = t.email;
  $("code-label").textContent = t.code;
  $("submit-code").textContent = t.verify;
  $("change-email").textContent = t.changeEmail;
  renderSendButton();
  $("login-message").textContent = client ? t[message] || "" : t.unconfigured;
  $("login-message").toggleAttribute("data-error",["sendError","sendLimited","codeError","loginError"].includes(message));
  if (!session) return;
  renderDashboard(t,history || {});
}
function renderDashboard(t, history) {
  for (const [id,key] of Object.entries({"overview-title":"overview","app-title":"app","source-title":"source","run-title":"run","slo-title":"slo","slo-note":"note","usage-title":"usage","usage-note":"usageNote","history-title":"history","date-title":"date","lesson-title":"lesson","evidence-title":"evidence"})) {
    $(id).textContent = t[key];
  }
  $("tabs").setAttribute("aria-label",t.heading);
  tabLinks.forEach(link => {
    const key = link.hash.slice(1);
    link.textContent = key === "raw" ? rawCopy[lang].title : engagementCopy[lang][key] || t[tabs[key]];
  });
  renderRaw();
  renderEngagement();
  $("status-message").hidden = Boolean(history.days);
  $("status-message").textContent = t.noSnapshot;
  const now = new Date();
  const date = dates(now).date;
  const current = history.current;
  const active = current?.date === date ? current.lesson : null;
  const p = active?.provenance;
  const evidence = current?.evidence;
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
    [t.archive,current?.archive],
    [t.provenance,p ? Object.entries(p).map(([key,source]) => {
      const label = typeof source === "string" ? source : source?.method;
      return `${t[key] || key}: ${t[label] || label || placeholder}`;
    }).join(" · ") : t.missing],
    [t.quizzes,active && current.quiz ? `${current.quiz.quizStored} / ${current.quiz.quizValid ?? placeholder}` : t.missing]
  ]);
  rows($("source-data"),[
    [t.snapshot,evidence?.date || t.missing],
    ...Object.entries(sources).map(([key,label]) => {
      const source = evidence?.sources?.[key];
      return [label,source ? `${t[source.status]} · ${source.records} ${t.records}` : t.missing];
    }),
    [t.europe,active ? (active.licensed ? t.licensed_full_text : t.gap) : t.missing]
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
  renderCharts(t,now,history);
  if (totals === null) $("usage-charts").textContent = t.usageError;
  else {
    const s = usageSeries(totals,now);
    $("usage-charts").replaceChildren(
      numericChart(t.active,s.days,[s.dau,s.wau,s.mau],["DAU","WAU","MAU"],t),
      numericChart(t.cohort,s.days,[s.fresh,s.returning],[t.fresh,t.returning],t));
  }
}
function forgetSession(preserveDraft = false) {
  clearTimeout(refreshTimer);
  sessionStorage.removeItem(sessionKey);
  session = history = totals = null;
  pageVersion++;
  sqlVersion++;
  rawPage = sqlResult = null;
  rawPending = sqlPending = false;
  rawError = sqlError = "";
  rawOffset = 0;
  for (const key of Object.keys(engagement)) engagement[key] = {};
  reportsOffset = 0;
  statusPending = false;
  for (const key of Object.keys(reportFilters)) $(`reports-${key}`).value = "";
  renderEngagement();
  if (!preserveDraft) sqlInput.value = sqlExample;
  renderRaw();
  for (const el of document.querySelectorAll("#dashboard dl, #dashboard .panels, #history")) el.replaceChildren();
}
function storedSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey));
    return saved?.accessToken && saved.refreshToken && Number.isFinite(saved.expiresAt) ? saved : null;
  } catch { return null; }
}
async function openSession(getSession, sessionError = "loginError") {
  busy = true;
  message = "checking";
  forgetSession(true);
  render();
  try {
    let next = await getSession();
    sessionError = "loginError";
    if (next.expiresAt <= Date.now()) next = await client.refresh(next.refreshToken);
    history = await client.snapshot(next.accessToken);
    totals = await client.daily(next.accessToken).catch(() => null);
    sessionStorage.setItem(sessionKey,JSON.stringify(next));
    session = next;
    message = "";
    refreshTimer = setTimeout(() => openSession(() => client.refresh(next.refreshToken)),Math.max(0,next.expiresAt-Date.now()));
  } catch {
    forgetSession();
    message = sessionError;
  } finally {
    busy = false;
    render();
    route();
  }
}
$("language").addEventListener("click",() => {
  lang = lang === "en" ? "vi" : "en";
  localStorage.setItem(langKey,lang);
  render();
});
$("theme").addEventListener("click",() => {
  dark = !dark;
  localStorage.setItem(themeKey,dark ? "dark" : "light");
  render();
});
function clearCode() {
  codeBoxes.forEach(box => { box.value = ""; });
}
function submitFilledCode() {
  if (pendingOtp && !busy && codeBoxes.every(box => /^[0-9]$/.test(box.value))) {
    $("verify-code").requestSubmit();
  }
}
function fillEmailCode(value) {
  const code = readEmailCode(value);
  if (!code) return false;
  codeBoxes.forEach((box,index) => { box.value = code[index]; });
  submitFilledCode();
  return true;
}
codeBoxes.forEach((box,index) => {
  box.addEventListener("focus",() => box.select());
  box.addEventListener("input",event => {
    if (fillEmailCode(box.value)) return;
    box.value = readEmailCodeDigit(box.value,event.data);
    if (!box.value) return;
    codeBoxes[index+1]?.focus();
    submitFilledCode();
  });
  box.addEventListener("paste",event => {
    if (fillEmailCode(event.clipboardData.getData("text"))) event.preventDefault();
  });
  box.addEventListener("keydown",event => {
    if (event.key !== "Backspace" || box.value || !index) return;
    event.preventDefault();
    codeBoxes[index-1].value = "";
    codeBoxes[index-1].focus();
  });
});
$("request-link").addEventListener("submit",async event => {
  event.preventDefault();
  if (!client || busy || Date.now() < resendAt) return;
  const email = $("email").value.trim();
  busy = true;
  message = "checking";
  render();
  try {
    const {verifier,challenge} = await createPkce();
    await client.sendLink(email,redirect,challenge);
    localStorage.setItem(verifierKey,verifier);
    localStorage.setItem(routeKey,selectedTab());
    localStorage.setItem(langKey,lang);
    pendingOtp = {email,verifier};
    clearCode();
    startResendCooldown();
    message = "linkSent";
  } catch (error) {
    if (error.status === 429) startResendCooldown();
    message = error.status === 429 ? "sendLimited" : "sendError";
  } finally {
    busy = false;
    render();
    if (message === "linkSent") codeBoxes[0].focus();
  }
});
$("change-email").addEventListener("click",() => {
  pendingOtp = null;
  clearCode();
  message = "";
  render();
  $("email").focus();
});
$("verify-code").addEventListener("submit",async event => {
  event.preventDefault();
  if (!pendingOtp || busy) return;
  const token = readEmailCode(codeBoxes.map(box => box.value).join(""));
  if (!token) return;
  const {email,verifier} = pendingOtp;
  await openSession(async () => {
    const next = await client.verifyOtp(email,token);
    if (localStorage.getItem(verifierKey) === verifier) {
      localStorage.removeItem(verifierKey);
      localStorage.removeItem(routeKey);
    }
    pendingOtp = null;
    clearCode();
    $("email").value = "";
    return next;
  },"codeError");
  if (message === "codeError") {
    clearCode();
    codeBoxes[0].focus();
  }
});
$("sign-out").addEventListener("click",() => {
  client.signOut(session.accessToken).catch(() => {});
  forgetSession();
  render();
  $("email").focus();
});
window.addEventListener("hashchange",route);
route();
render();
if (client) {
  const saved = storedSession();
  if (callback.code || callback.error) {
    const verifier = localStorage.getItem(verifierKey);
    const requestedTab = localStorage.getItem(routeKey);
    localStorage.removeItem(verifierKey);
    localStorage.removeItem(routeKey);
    if (callback.code && verifier && !callback.error) {
      if (Object.hasOwn(tabs,requestedTab)) {
        window.history.replaceState(null,"",`#${requestedTab}`);
        route();
      }
      await openSession(() => client.exchange(callback.code,verifier));
    } else { message = "loginError"; render(); }
  } else if (saved) await openSession(() => saved);
}
