function isPublicKey(key) {
  if (/^sb_publishable_[\w-]+$/.test(key)) return true;
  try {
    const parts = key.split(".");
    if (parts.length !== 3) return false;
    const claims = JSON.parse(atob(parts[1].replaceAll("-","+").replaceAll("_","/")));
    return claims.role === "anon";
  } catch { return false; }
}

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");

export function readEmailCode(value) {
  const digits = value.replace(/[\s-]/g,"");
  return /^[0-9]{6}$/.test(digits) ? digits : null;
}

export function readEmailCodeDigit(value, inserted) {
  return /^[0-9]$/.test(inserted) ? inserted : value.replace(/[^0-9]/g,"").slice(0,1);
}

export function resultCsv(columns, rows) {
  const encode = value => {
    let text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
    if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"','""') + '"';
  };
  return [columns,...rows.map(row => columns.map(column => row[column]))].map(row => row.map(encode).join(",")).join("\r\n") + "\r\n";
}

export async function createPkce(secure = crypto) {
  const verifier = base64url(secure.getRandomValues(new Uint8Array(32)));
  const digest = await secure.subtle.digest("SHA-256",new TextEncoder().encode(verifier));
  return {verifier,challenge:base64url(new Uint8Array(digest))};
}

export function readCallback(href) {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const code = url.searchParams.get("code");
  const error = [url.searchParams,hash].some(params => ["error","error_code","error_description"].some(key => params.has(key)));
  for (const key of ["code","error","error_code","error_description"]) url.searchParams.delete(key);
  if (["error","error_code","error_description","access_token","refresh_token"].some(key => hash.has(key))) url.hash = "";
  return {code,error,url:url.href};
}

export function usageClient(url, key, load = fetch) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) || !isPublicKey(key)) return null;
  const base = url.replace(/\/$/,"");
  async function post(path, body, token, dataRequest = false) {
    const headers = {apikey:key,"Content-Type":"application/json"};
    if (token) headers.Authorization = `Bearer ${token}`;
    const result = await load(base + path,{method:"POST",headers,body:JSON.stringify(body),cache:"no-store",
      ...(dataRequest ? {signal:AbortSignal.timeout(12000)} : {})});
    if (!result.ok) {
      const error = new Error(`Supabase HTTP ${result.status}`);
      error.status = result.status;
      if (dataRequest) error.code = (await result.json().catch(() => null))?.code;
      throw error;
    }
    return result.status === 204 ? null : result.json();
  }
  async function session(path, body) {
    const data = await post(path,body);
    if (!data?.access_token || !data.refresh_token || !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
      throw new Error("Supabase did not return a valid session");
    }
    return {accessToken:data.access_token,refreshToken:data.refresh_token,expiresAt:Date.now()+data.expires_in*1000};
  }
  const isRows = rows => Array.isArray(rows) && rows.every(row => row && typeof row === "object" && !Array.isArray(row));
  async function ownerData(name, token, payload = {}) {
    if (!token) throw new Error("Login required");
    return post(`/rest/v1/rpc/${name}`,payload,token,true);
  }
  return {
    sendLink: (email, redirect, challenge) => post(`/auth/v1/otp?${new URLSearchParams({redirect_to:redirect})}`,
      {email,create_user:false,code_challenge:challenge,code_challenge_method:"s256"}),
    verifyOtp: (email, token) => session("/auth/v1/verify",{email,token,type:"email"}),
    exchange: (code, verifier) => session("/auth/v1/token?grant_type=pkce",{auth_code:code,code_verifier:verifier}),
    refresh: token => session("/auth/v1/token?grant_type=refresh_token",{refresh_token:token}),
    async snapshot(token) {
      if (!token) throw new Error("Login required");
      const data = await post("/rest/v1/rpc/admin_snapshot",{},token);
      if (data !== null && (typeof data !== "object" || Array.isArray(data))) throw new Error("Invalid status snapshot");
      return data;
    },
    async daily(token) {
      if (!token) throw new Error("Login required");
      const rows = await post("/rest/v1/rpc/usage_daily",{},token);
      if (!Array.isArray(rows)) throw new Error("Invalid usage data");
      return rows;
    },
    async rawPage(token, table, offset) {
      if (!token) throw new Error("Login required");
      const rows = await post("/rest/v1/rpc/admin_raw_page",{table_name:table,page_offset:offset},token,true);
      if (!isRows(rows) || rows.length > 51) throw new Error("Invalid raw data");
      return {rows:rows.slice(0,50),more:rows.length > 50};
    },
    async query(token, sql) {
      if (!token) throw new Error("Login required");
      const result = await post("/rest/v1/rpc/admin_query",{sql},token,true);
      if (!Array.isArray(result?.columns) || !result.columns.every(c => typeof c === "string" && c.length > 0) ||
          (result.truncated !== undefined && typeof result.truncated !== "boolean") ||
          !isRows(result.rows) || result.rows.length > 1000) throw new Error("Invalid SQL result");
      return result;
    },
    async feedbackSummary(token) {
      const data = await ownerData("admin_feedback_summary",token);
      if (!data?.totals || !isRows(data.lessons) || !isRows(data.daily)) throw new Error("Invalid feedback summary");
      return data;
    },
    async behaviorSummary(token) {
      const data = await ownerData("admin_behavior_summary",token);
      if (!data?.quiz || !isRows(data.breakdown) || !isRows(data.lessons) || !isRows(data.daily)) throw new Error("Invalid behavior summary");
      return data;
    },
    async feedbackPage(token, status, reason, offset) {
      const rows = await ownerData("admin_feedback_page",token,{p_status:status || null,p_reason:reason || null,p_offset:offset});
      if (!isRows(rows) || rows.length > 51) throw new Error("Invalid feedback page");
      return {rows:rows.slice(0,50),more:rows.length > 50};
    },
    async setFeedbackStatus(token, id, status) {
      const data = await ownerData("admin_set_feedback_status",token,{p_id:id,p_status:status});
      if (data?.ok !== true) throw new Error("Could not update report");
    },
    signOut: token => post("/auth/v1/logout?scope=local",{},token)
  };
}
