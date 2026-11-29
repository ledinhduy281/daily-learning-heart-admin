import {execFileSync} from "node:child_process";

export function seedHistory(cwd) {
  const git = args => execFileSync("git",args,{cwd,encoding:"utf8"});
  const revision = git(["log","-1","--first-parent","--no-renames","--diff-filter=AM","--format=%H","HEAD","--","history.json"]).trim();
  if (!revision) throw new Error("No Git history.json snapshot found for the initial import");
  return JSON.parse(git(["show",`${revision}:history.json`]));
}

function keyHeaders(key) {
  if (/^sb_secret_[\w-]+$/.test(key)) return {apikey:key};
  try {
    const segments = key.split(".");
    if (segments.length === 3 && JSON.parse(Buffer.from(segments[1],"base64url")).role === "service_role") {
      return {apikey:key,Authorization:`Bearer ${key}`};
    }
  } catch {}
  throw new Error("SUPABASE_SERVICE_ROLE_KEY must be a Supabase secret or service_role key");
}

export function historyStore(url, key, load = fetch) {
  if (!key) throw new Error("Missing GitHub Actions secret SUPABASE_SERVICE_ROLE_KEY");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) throw new Error("Invalid Supabase project URL");
  const endpoint = url.replace(/\/$/,"") + "/rest/v1/admin_history";
  const headers = keyHeaders(key);
  async function request(query, options) {
    let result;
    try {
      result = await load(endpoint + query,{...options,cache:"no-store",signal:AbortSignal.timeout(12000)});
    } catch {
      throw new Error("Could not reach Supabase status storage");
    }
    if (!result.ok) throw new Error(`Supabase status storage returned HTTP ${result.status}`);
    return result;
  }
  return {
    async read() {
      const result = await request("?id=eq.1&select=snapshot",{headers});
      const rows = await result.json();
      if (!Array.isArray(rows) || rows.some(row => !row.snapshot || typeof row.snapshot !== "object" || Array.isArray(row.snapshot))) {
        throw new Error("Invalid Supabase status snapshot");
      }
      return rows[0]?.snapshot ?? null;
    },
    async write(snapshot) {
      await request("?on_conflict=id",{method:"POST",headers:{...headers,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates"},
        body:JSON.stringify({id:1,snapshot})});
    }
  };
}
