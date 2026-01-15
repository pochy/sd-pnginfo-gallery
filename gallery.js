const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();

const ROOT_DIR = process.env.ROOT_DIR || "/path/to/outputs";
const PORT = process.env.PORT || 8080;
const HOST = process.env.HOST || "0.0.0.0";

function safeJoin(root, reqPath) {
  const p = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, "");
  return path.join(root, p);
}

// 画像は静的配信
app.use("/files", express.static(ROOT_DIR, { fallthrough: false }));

// ギャラリー（ディレクトリ指定可）
app.get("/", (req, res) => {
  const rel = (req.query.dir || "").toString();
  const dir = safeJoin(ROOT_DIR, rel);

  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    return res.status(404).send("Directory not found");
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });

  const folders = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  const images = entries
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .filter((n) => /\.(png|jpe?g|webp|gif)$/i.test(n))
    .sort((a, b) => b.localeCompare(a)); // 新しそうなのを上に（雑）

  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

  const base = rel ? `?dir=${encodeURIComponent(rel)}` : "";
  const parent = rel ? path.dirname(rel).replace(/\\/g, "/") : "";

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(`<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>SD Gallery</title>
<style>
  body{font-family:system-ui, sans-serif; margin:16px;}
  .top{display:flex; gap:12px; align-items:center; flex-wrap:wrap;}
  a{color:inherit;}
  .grid{display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:12px; margin-top:16px;}
  .card{border:1px solid #ddd; border-radius:12px; padding:8px; overflow:hidden;}
  img{width:100%; height:220px; object-fit:cover; border-radius:10px; display:block;}
  .name{font-size:12px; margin-top:6px; word-break:break-all; opacity:.8;}
  .folders{display:flex; flex-wrap:wrap; gap:8px; margin-top:12px;}
  .pill{border:1px solid #ddd; border-radius:999px; padding:6px 10px; text-decoration:none;}
</style>
</head>
<body>
  <div class="top">
    <strong>SD Gallery</strong>
    <span>dir: /${esc(rel)}</span>
    ${rel ? `<a class="pill" href="/?dir=${encodeURIComponent(parent === "." ? "" : parent)}">⬅ parent</a>` : ""}
  </div>

  ${folders.length ? `
  <div class="folders">
    ${folders.map(f => {
      const next = rel ? `${rel}/${f}` : f;
      return `<a class="pill" href="/?dir=${encodeURIComponent(next)}">📁 ${esc(f)}</a>`;
    }).join("")}
  </div>` : ""}

  <div class="grid">
    ${images.map(img => {
      const fileRel = rel ? `${rel}/${img}` : img;
      const url = `/files/${encodeURI(fileRel)}`;
      return `<div class="card">
        <a href="${url}" target="_blank" rel="noopener">
          <img src="${url}" loading="lazy" alt="${esc(img)}" />
        </a>
        <div class="name">${esc(img)}</div>
      </div>`;
    }).join("")}
  </div>
</body>
</html>`);
});

app.listen(PORT, HOST, () => {
  console.log(`Gallery: http://${HOST === "0.0.0.0" ? "YOUR_LAN_IP" : HOST}:${PORT}`);
  console.log(`Serving: ${ROOT_DIR}`);
});
