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
  async function post(path, body, token) {
    const headers = {apikey:key,"Content-Type":"application/json"};
    if (token) headers.Authorization = `Bearer ${token}`;
    const result = await load(base + path,{method:"POST",headers,body:JSON.stringify(body),cache:"no-store"});
    if (!result.ok) throw new Error(`Supabase HTTP ${result.status}`);
    return result.status === 204 ? null : result.json();
  }
  async function session(grant, body) {
    const data = await post(`/auth/v1/token?grant_type=${grant}`,body);
    if (!data?.access_token || !data.refresh_token || !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
      throw new Error("Supabase did not return a valid session");
    }
    return {accessToken:data.access_token,refreshToken:data.refresh_token,expiresAt:Date.now()+data.expires_in*1000};
  }
  return {
    sendLink: (email, redirect, challenge) => post(`/auth/v1/otp?${new URLSearchParams({redirect_to:redirect})}`,
      {email,create_user:false,code_challenge:challenge,code_challenge_method:"s256"}),
    exchange: (code, verifier) => session("pkce",{auth_code:code,code_verifier:verifier}),
    refresh: token => session("refresh_token",{refresh_token:token}),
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
    signOut: token => post("/auth/v1/logout?scope=local",{},token)
  };
}
