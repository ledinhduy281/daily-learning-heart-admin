import {supabaseUrl, supabasePublishableKey} from "./config.mjs";
import {numericChart, usageSeries} from "./charts.mjs";
import {usageClient} from "./usage-client.mjs";

const vi = {
  heading:"Số liệu sử dụng", intro:"Chỉ chủ tài khoản được phép xem. Số liệu đếm trình duyệt trực tuyến, không phải số người.",
  back:"Trạng thái công khai", login:"Đăng nhập", stats:"Sử dụng trong 30 ngày", email:"Email",
  send:"Gửi mã đăng nhập", code:"Mã trong email", verify:"Đăng nhập", startOver:"Đổi email", signOut:"Đăng xuất",
  unconfigured:"Trang số liệu riêng chưa được cấu hình.", checking:"Đang xử lý…",
  codeSent:"Nếu địa chỉ được phép đăng nhập, bạn sẽ nhận được mã qua email.",
  sendError:"Không gửi được mã. Vui lòng thử lại sau.", loginError:"Không xem được số liệu. Hãy kiểm tra mã và dùng tài khoản chủ sở hữu.",
  active:"Trình duyệt hoạt động", cohort:"Trình duyệt mới và quay lại theo ngày",
  fresh:"Mới", returning:"Quay lại", date:"Ngày (giờ VN)", missing:"Thiếu dữ liệu", noChartData:"Chưa có dữ liệu để vẽ biểu đồ.",
  chartTable:"Xem bảng dữ liệu", chartTableHint:"Mở bảng dữ liệu dưới biểu đồ để đọc giá trị theo ngày."
};
const en = {
  heading:"Usage metrics", intro:"Owner access only. Metrics count online browsers, not people.",
  back:"Public status", login:"Sign in", stats:"30-day usage", email:"Email",
  send:"Send sign-in code", code:"Email code", verify:"Sign in", startOver:"Change email", signOut:"Sign out",
  unconfigured:"The private metrics page is not configured.", checking:"Working…",
  codeSent:"If the address is eligible to sign in, a code will arrive by email.",
  sendError:"Could not send a code. Please try again later.", loginError:"Could not open usage metrics. Check the code and use the owner account.",
  active:"Active browsers", cohort:"New and returning browsers by day",
  fresh:"New", returning:"Returning", date:"Date (Vietnam time)", missing:"Missing data", noChartData:"No observations to plot yet.",
  chartTable:"View data table", chartTableHint:"Open the data table below for values by date."
};
const $ = id => document.getElementById(id);
const client = usageClient(supabaseUrl,supabasePublishableKey);
let lang = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "vi";
let step = "email", message = "", email = "", token = "", totals = null, busy = false;

function render() {
  const t = lang === "en" ? en : vi;
  document.documentElement.lang = lang;
  document.title = `${t.heading} · Daily Learning Heart`;
  $("usage-language").textContent = lang === "en" ? "Tiếng Việt" : "English";
  $("usage-section").textContent = step === "signedIn" ? t.stats : t.login;
  $("usage-message").textContent = client ? t[message] || "" : t.unconfigured;
  for (const [id,key] of Object.entries({
    "usage-heading":"heading","usage-intro":"intro","public-status":"back","email-label":"email","send-code":"send",
    "code-label":"code",verify:"verify","start-over":"startOver","sign-out":"signOut"
  })) $(id).textContent = t[key];
  $("request-code").hidden = !client || step !== "email";
  $("verify-code").hidden = step !== "code";
  $("sign-out").hidden = step !== "signedIn";
  for (const id of ["send-code","verify","start-over"]) $(id).disabled = busy;
  const charts = $("usage-charts");
  if (!totals) {
    charts.replaceChildren();
    return;
  }
  const s = usageSeries(totals,new Date());
  charts.replaceChildren(
    numericChart(t.active,s.days,[s.dau,s.wau,s.mau],["DAU","WAU","MAU"],t),
    numericChart(t.cohort,s.days,[s.fresh,s.returning],[t.fresh,t.returning],t)
  );
}

$("usage-language").addEventListener("click",() => { lang = lang === "en" ? "vi" : "en"; render(); });
$("request-code").addEventListener("submit",async event => {
  event.preventDefault();
  if (!client || busy) return;
  email = $("email").value.trim();
  busy = true;
  message = "checking";
  render();
  try {
    await client.sendCode(email);
    step = "code";
    message = "codeSent";
  } catch {
    message = "sendError";
  } finally {
    busy = false;
    render();
    if (step === "code") $("code").focus();
  }
});
$("verify-code").addEventListener("submit",async event => {
  event.preventDefault();
  if (!client || busy) return;
  const code = $("code").value.trim();
  $("code").value = "";
  busy = true;
  message = "checking";
  render();
  try {
    token = await client.verifyCode(email,code);
    totals = await client.daily(token);
    step = "signedIn";
    message = "";
    email = "";
    $("email").value = "";
  } catch {
    token = "";
    message = "loginError";
  } finally {
    busy = false;
    render();
    if (step === "code") $("code").focus();
  }
});
$("start-over").addEventListener("click",() => {
  step = "email";
  message = "";
  $("code").value = "";
  render();
  $("email").focus();
});
$("sign-out").addEventListener("click",() => {
  client.signOut(token).catch(() => {});
  token = "";
  totals = null;
  step = "email";
  render();
  $("email").focus();
});
render();
