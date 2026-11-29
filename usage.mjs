import {supabaseUrl, supabasePublishableKey} from "./config.mjs";
import {numericChart, usageSeries} from "./charts.mjs";
import {createPkce, readCallback, usageClient} from "./usage-client.mjs";

const vi = {
  heading:"Số liệu sử dụng", intro:"Chỉ chủ tài khoản được phép xem. Số liệu đếm trình duyệt trực tuyến, không phải số người.",
  back:"Trạng thái công khai", login:"Đăng nhập", stats:"Sử dụng trong 30 ngày", email:"Email",
  send:"Gửi liên kết đăng nhập", signOut:"Đăng xuất",
  unconfigured:"Trang số liệu riêng chưa được cấu hình.", checking:"Đang xử lý…",
  linkSent:"Nếu địa chỉ được phép đăng nhập, hãy mở liên kết trong email bằng trình duyệt này.",
  sendError:"Không gửi được liên kết. Vui lòng thử lại sau.", loginError:"Không xem được số liệu. Hãy yêu cầu liên kết mới trong trình duyệt này và dùng tài khoản chủ sở hữu.",
  active:"Trình duyệt hoạt động", cohort:"Trình duyệt mới và quay lại theo ngày",
  fresh:"Mới", returning:"Quay lại", date:"Ngày (giờ VN)", missing:"Thiếu dữ liệu", noChartData:"Chưa có dữ liệu để vẽ biểu đồ.",
  chartTable:"Xem bảng dữ liệu", chartTableHint:"Mở bảng dữ liệu dưới biểu đồ để đọc giá trị theo ngày."
};
const en = {
  heading:"Usage metrics", intro:"Owner access only. Metrics count online browsers, not people.",
  back:"Public status", login:"Sign in", stats:"30-day usage", email:"Email",
  send:"Send sign-in link", signOut:"Sign out",
  unconfigured:"The private metrics page is not configured.", checking:"Working…",
  linkSent:"If the address is eligible to sign in, open the emailed link in this browser.",
  sendError:"Could not send the link. Please try again later.", loginError:"Could not open usage metrics. Request a new link in this browser and use the owner account.",
  active:"Active browsers", cohort:"New and returning browsers by day",
  fresh:"New", returning:"Returning", date:"Date (Vietnam time)", missing:"Missing data", noChartData:"No observations to plot yet.",
  chartTable:"View data table", chartTableHint:"Open the data table below for values by date."
};
const $ = id => document.getElementById(id);
const client = usageClient(supabaseUrl,supabasePublishableKey);
const sessionKey = `dlh-usage-session:${supabaseUrl}`;
const verifierKey = `dlh-usage-verifier:${supabaseUrl}`;
const langKey = "dlh-usage-language";
const redirect = new URL(location.pathname,location.origin).href;
const callback = readCallback(location.href);
if (callback.url !== location.href) history.replaceState(null,"",callback.url);
let lang = (new URLSearchParams(location.search).get("lang") ?? localStorage.getItem(langKey)) === "en" ? "en" : "vi";
let message = "", session = null, totals = null, busy = false, refreshTimer;

function render() {
  const t = lang === "en" ? en : vi;
  document.documentElement.lang = lang;
  document.title = `${t.heading} · Daily Learning Heart`;
  $("usage-language").textContent = lang === "en" ? "Tiếng Việt" : "English";
  $("usage-section").textContent = session ? t.stats : t.login;
  $("usage-message").textContent = client ? t[message] || "" : t.unconfigured;
  for (const [id,key] of Object.entries({
    "usage-heading":"heading","usage-intro":"intro","public-status":"back","email-label":"email","send-link":"send","sign-out":"signOut"
  })) $(id).textContent = t[key];
  $("request-link").hidden = !client || Boolean(session);
  $("sign-out").hidden = !session;
  for (const id of ["send-link","sign-out"]) $(id).disabled = busy;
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

function forgetSession() {
  clearTimeout(refreshTimer);
  sessionStorage.removeItem(sessionKey);
  session = null;
  totals = null;
}
function storedSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey));
    return saved?.accessToken && saved.refreshToken && Number.isFinite(saved.expiresAt) ? saved : null;
  } catch { return null; }
}
async function openSession(getSession) {
  busy = true;
  message = "checking";
  render();
  try {
    let next = await getSession();
    if (next.expiresAt <= Date.now()) next = await client.refresh(next.refreshToken);
    totals = await client.daily(next.accessToken);
    sessionStorage.setItem(sessionKey,JSON.stringify(next));
    session = next;
    message = "";
    refreshTimer = setTimeout(() => openSession(() => client.refresh(next.refreshToken)),
      Math.max(0,next.expiresAt-Date.now()));
  } catch {
    forgetSession();
    message = "loginError";
  } finally {
    busy = false;
    render();
  }
}

$("usage-language").addEventListener("click",() => {
  lang = lang === "en" ? "vi" : "en";
  localStorage.setItem(langKey,lang);
  render();
});
$("request-link").addEventListener("submit",async event => {
  event.preventDefault();
  if (!client || busy) return;
  const email = $("email").value.trim();
  busy = true;
  message = "checking";
  render();
  try {
    const {verifier,challenge} = await createPkce();
    localStorage.setItem(verifierKey,verifier);
    localStorage.setItem(langKey,lang);
    try {
      await client.sendLink(email,redirect,challenge);
    } catch (error) {
      if (localStorage.getItem(verifierKey) === verifier) localStorage.removeItem(verifierKey);
      throw error;
    }
    $("email").value = "";
    message = "linkSent";
  } catch {
    message = "sendError";
  } finally {
    busy = false;
    render();
  }
});
$("sign-out").addEventListener("click",() => {
  client.signOut(session.accessToken).catch(() => {});
  forgetSession();
  render();
  $("email").focus();
});
render();
if (client) {
  const saved = storedSession();
  if (callback.code || callback.error) {
    const verifier = localStorage.getItem(verifierKey);
    localStorage.removeItem(verifierKey);
    if (callback.code && verifier && !callback.error) await openSession(() => client.exchange(callback.code,verifier));
    else { message = "loginError"; render(); }
  } else if (saved) await openSession(() => saved);
}
