function isPublicKey(key) {
  if (/^sb_publishable_[\w-]+$/.test(key)) return true;
  try {
    const parts = key.split(".");
    if (parts.length !== 3) return false;
    const claims = JSON.parse(atob(parts[1].replaceAll("-","+").replaceAll("_","/")));
    return claims.role === "anon";
  } catch { return false; }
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
  return {
    sendCode: email => post("/auth/v1/otp",{email,create_user:false}),
    async verifyCode(email, token) {
      const response = await post("/auth/v1/verify",{email,token,type:"email"});
      if (!response?.access_token) throw new Error("Supabase did not return an access token");
      return response.access_token;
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
