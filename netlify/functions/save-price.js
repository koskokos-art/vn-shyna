// Netlify Function: сохраняет прайс в приватный репозиторий.
// Переменные окружения в Netlify: GITHUB_TOKEN, ADMIN_PASSWORD, GH_REPO, GH_PATH, GH_BRANCH
const API = "https://api.github.com";

const REPO = process.env.GH_REPO || "neworrg/client-vn-shyna";
const PATH = process.env.GH_PATH || "public/data/prices.csv";
const BRANCH = process.env.GH_BRANCH || "main";

const json = (code, body) => ({
  statusCode: code,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  body: JSON.stringify(body)
});

const esc = (v) => {
  const s = String(v == null ? "" : v).trim();
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function buildCsv(data) {
  const lines = ["Ключ;Значення;Ціна"];
  const winter = (data.winter || "").trim();
  const summer = (data.summer || "").trim();
  if (winter) lines.push(`ЗИМА;-;${esc(winter)}`);
  if (summer) lines.push(`ЛІТО;-;${esc(summer)}`);
  for (const r of data.rows || []) {
    if (!String(r.name || "").trim()) continue;
    lines.push(`${esc(r.name)};${esc(r.desc || "-")};${esc(r.price)}`);
  }
  return lines.join("\n") + "\n";
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });

  const token = process.env.GITHUB_TOKEN;
  const password = process.env.ADMIN_PASSWORD;
  if (!token || !password) return json(500, { error: "не налаштовано на сервері" });

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "bad json" });
  }

  if (String(payload.password || "") !== password) return json(401, { error: "Невірний пароль" });

  const csv = buildCsv(payload);
  const url = `${API}/repos/${REPO}/contents/${PATH}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "netlify-admin"
  };

  try {
    const head = await fetch(`${url}?ref=${BRANCH}`, { headers });
    let sha = null;
    if (head.ok) sha = (await head.json()).sha;
    else if (head.status !== 404) return json(502, { error: `github ${head.status}` });

    const put = await fetch(url, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        message: "Ціни оновлено через адмінку",
        content: Buffer.from(csv, "utf8").toString("base64"),
        branch: BRANCH,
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
};
