// Cloudflare Pages Function: сохраняет прайс в приватный репозиторий.
// Переменные окружения (Pages → Settings → Environment variables):
//   GITHUB_TOKEN  — fine-grained PAT, только этот репозиторий, Contents: Read and write
//   ADMIN_PASSWORD — пароль для админки
// Необязательные: GH_REPO, GH_PATH, GH_BRANCH

const API = "https://api.github.com";

const json = (code, body) =>
  new Response(JSON.stringify(body), {
    status: code,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });

const esc = (v) => {
  const s = String(v == null ? "" : v).trim();
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function buildCsv(data) {
  const lines = ["Ключ;Значення;Ціна"];
  const winter = String(data.winter || "").trim();
  const summer = String(data.summer || "").trim();
  if (winter) lines.push(`ЗИМА;-;${esc(winter)}`);
  if (summer) lines.push(`ЛІТО;-;${esc(summer)}`);
  for (const r of data.rows || []) {
    if (!String(r.name || "").trim()) continue;
    lines.push(`${esc(r.name)};${esc(r.desc || "-")};${esc(r.price)}`);
  }
  return lines.join("\n") + "\n";
}

function toBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function onRequestPost({ request, env }) {
  const token = env.GITHUB_TOKEN;
  const password = env.ADMIN_PASSWORD;
  if (!token || !password) return json(500, { error: "не налаштовано на сервері" });

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json(400, { error: "bad json" });
  }

  if (String(payload.password || "") !== password) return json(401, { error: "Невірний пароль" });

  const repo = env.GH_REPO || "neworrg/client-vn-shyna";
  const path = env.GH_PATH || "public/data/prices.csv";
  const branch = env.GH_BRANCH || "main";
  const url = `${API}/repos/${repo}/contents/${path}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "cf-admin"
  };

  try {
    const head = await fetch(`${url}?ref=${branch}`, { headers });
    let sha = null;
    if (head.ok) sha = (await head.json()).sha;
    else if (head.status !== 404) return json(502, { error: `github ${head.status}` });

    const put = await fetch(url, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        message: "Ціни оновлено через адмінку",
        content: toBase64(buildCsv(payload)),
        branch,
        ...(sha ? { sha } : {})
      })
    });

    if (!put.ok) {
      const t = await put.text();
      return json(502, { error: `commit ${put.status}`, detail: t.slice(0, 200) });
    }

    return json(200, { ok: true, updated: new Date().toISOString() });
  } catch (e) {
    return json(500, { error: String(e && e.message ? e.message : e) });
  }
}
