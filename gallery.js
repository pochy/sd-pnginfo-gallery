const express = require("express");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const app = express();

const ROOT_DIR = process.env.ROOT_DIR || "/path/to/outputs";
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || "0.0.0.0";
const clients = new Set();

function safeJoin(root, reqPath) {
  const p = path.normalize(reqPath || "").replace(/^(\.\.(\/|\\|$))+/, "");
  return path.join(root, p);
}
function isImage(name) {
  return /\.(png|jpe?g|webp|gif)$/i.test(name);
}
function isPng(name) {
  return /\.png$/i.test(name);
}

app.use("/files", express.static(ROOT_DIR, { fallthrough: false }));
app.use(express.static(path.join(__dirname, "public")));

// ---- SSE (hot reload) ----

app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write(`retry: 2000\n`);

  clients.add(res);
  res.write(`data: ${JSON.stringify({ type: "connected" })}\n\n`);

  const keepAlive = setInterval(() => {
    if (res.writableEnded) return;
    res.write(": ping\n\n");
  }, 15000);

  req.on("close", () => {
    clearInterval(keepAlive);
    clients.delete(res);
  });
});

function broadcastChange(payload) {
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    res.write(data);
  }
}

// ファイル変更を検知して SSE で通知（簡易ホットリロード）
const watchers = new Map();
let changeTimer = null;

function scheduleChangeNotice(relPath) {
  if (changeTimer) return;
  changeTimer = setTimeout(() => {
    changeTimer = null;
    broadcastChange({ type: "change", dir: relPath || "" });
  }, 300);
}

function watchDir(dir) {
  if (watchers.has(dir)) return;
  try {
    const watcher = fs.watch(dir, { persistent: false }, (eventType, filename) => {
      const name = filename ? filename.toString() : "";
      const full = name ? path.join(dir, name) : null;
      let relevant = false;

      if (full && fs.existsSync(full)) {
        try {
          const st = fs.statSync(full);
          if (st.isDirectory()) {
            // 新しいサブフォルダも監視対象にする
            watchDir(full);
            relevant = true;
          } else if (st.isFile() && isImage(full)) {
            relevant = true;
          }
        } catch (e) {
          // ignore
        }
      } else {
        // 削除・リネーム
        relevant = true;
      }

      if (relevant) {
        const rel = path.relative(ROOT_DIR, dir).replace(/\\/g, "/");
        scheduleChangeNotice(rel);
      }
    });
    watcher.on("error", (err) => {
      console.warn("watch error:", dir, err.message);
      watchers.delete(dir);
    });
    watchers.set(dir, watcher);
  } catch (e) {
    console.warn("failed to watch:", dir, e.message);
  }
}

function initWatchers() {
  if (!fs.existsSync(ROOT_DIR)) {
    console.warn("ROOT_DIR not found, watch disabled:", ROOT_DIR);
    return;
  }
  const stack = [ROOT_DIR];
  while (stack.length) {
    const d = stack.pop();
    watchDir(d);
    try {
      const entries = fs.readdirSync(d, { withFileTypes: true });
      for (const ent of entries) {
        if (ent.isDirectory()) {
          stack.push(path.join(d, ent.name));
        }
      }
    } catch (e) {
      console.warn("scan error:", d, e.message);
    }
  }
}

app.get("/api/list", (req, res) => {
  const rel = String(req.query.dir || "");
  const dir = safeJoin(ROOT_DIR, rel);

  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    return res.status(404).json({ error: "Directory not found" });
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });

  const folders = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  const images = entries
    .filter((e) => e.isFile() && isImage(e.name))
    .map((e) => {
      const full = path.join(dir, e.name);
      const st = fs.statSync(full);
      return { name: e.name, mtime: st.mtimeMs, size: st.size };
    })
    .sort((a, b) => b.mtime - a.mtime);

  res.json({ dir: rel, parent: rel ? path.dirname(rel).replace(/\\/g, "/") : "", folders, images });
});

app.get("/api/meta", (req, res) => {
  const rel = String(req.query.file || "");
  const full = safeJoin(ROOT_DIR, rel);

  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    return res.status(404).json({ error: "File not found" });
  }
  if (!isPng(full)) {
    return res.json({ file: rel, type: "non-png", parameters: null, parsed: null });
  }

  try {
    const buf = fs.readFileSync(full);
    const parameters = extractSdParametersFromPng(buf);
    const parsed = parameters ? parseA1111Parameters(parameters) : null;
    res.json({ file: rel, type: "png", parameters, parsed });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

// ---- PNG parsing (tEXt / zTXt / iTXt) ----

const PNG_SIG = Buffer.from([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]);

function extractSdParametersFromPng(buf) {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;

  let offset = 8;
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) break;

    if (type === "tEXt") {
      const { key, value } = parseTextChunk(buf.subarray(dataStart, dataEnd));
      if (key === "parameters") return value;
    } else if (type === "zTXt") {
      const { key, value } = parseZtxtChunk(buf.subarray(dataStart, dataEnd));
      if (key === "parameters") return value;
    } else if (type === "iTXt") {
      const { key, value } = parseItxtChunk(buf.subarray(dataStart, dataEnd));
      if (key === "parameters") return value;
    }

    offset = dataEnd + 4; // +CRC
    if (type === "IEND") break;
  }
  return null;
}

function parseTextChunk(chunk) {
  const nul = chunk.indexOf(0x00);
  if (nul < 0) return { key: "", value: "" };
  const key = chunk.toString("latin1", 0, nul);
  const value = chunk.toString("utf8", nul + 1);
  return { key, value };
}

function parseZtxtChunk(chunk) {
  const nul = chunk.indexOf(0x00);
  if (nul < 0 || nul + 2 > chunk.length) return { key: "", value: "" };
  const key = chunk.toString("latin1", 0, nul);
  const compMethod = chunk[nul + 1]; // usually 0
  const compData = chunk.subarray(nul + 2);
  if (compMethod !== 0) return { key, value: "" };
  const value = zlib.inflateSync(compData).toString("utf8");
  return { key, value };
}

function parseItxtChunk(chunk) {
  // keyword\0 compressionFlag compressionMethod languageTag\0 translatedKeyword\0 text
  let i = 0;
  const nul1 = chunk.indexOf(0x00, i);
  if (nul1 < 0) return { key: "", value: "" };
  const key = chunk.toString("latin1", i, nul1);
  i = nul1 + 1;

  if (i + 2 > chunk.length) return { key, value: "" };
  const compressionFlag = chunk[i]; i++;
  const compressionMethod = chunk[i]; i++;

  const nul2 = chunk.indexOf(0x00, i);
  if (nul2 < 0) return { key, value: "" };
  // const languageTag = chunk.toString("latin1", i, nul2);
  i = nul2 + 1;

  const nul3 = chunk.indexOf(0x00, i);
  if (nul3 < 0) return { key, value: "" };
  // const translatedKeyword = chunk.toString("utf8", i, nul3);
  i = nul3 + 1;

  let textBytes = chunk.subarray(i);
  if (compressionFlag === 1) {
    if (compressionMethod !== 0) return { key, value: "" };
    textBytes = zlib.inflateSync(textBytes);
  }
  const value = textBytes.toString("utf8");
  return { key, value };
}

// ---- A1111/Forge/reForge "parameters" string parsing ----
function parseA1111Parameters(parameters) {
  // result.kv: {Key: Value}
  // result.kvOrdered: [{k,v}]  ←表示順序を維持
  // result.core: 主要項目だけを抜き出したオブジェクト
  const result = {
    prompt: "",
    negative: "",
    othersRaw: "",
    kv: {},
    kvOrdered: [],
    core: {}, // ←ここに整理済みを入れる
  };

  const text = String(parameters || "").trim();
  if (!text) return result;

  const lines = text.split(/\r?\n/);
  const negIdx = lines.findIndex((l) => l.startsWith("Negative prompt:"));
  const lastLine = lines[lines.length - 1];
  const hasPairs = /:\s/.test(lastLine) && /,\s/.test(lastLine);

  if (negIdx >= 0) {
    result.prompt = lines.slice(0, negIdx).join("\n").trim();

    const negFirst = lines[negIdx].replace(/^Negative prompt:\s?/, "");
    const afterNeg = lines.slice(negIdx + 1);

    if (hasPairs && afterNeg.length > 0) {
      result.negative = [negFirst, ...afterNeg.slice(0, -1)].join("\n").trim();
      result.othersRaw = afterNeg[afterNeg.length - 1].trim();
    } else {
      result.negative = [negFirst, ...afterNeg].join("\n").trim();
    }
  } else {
    if (hasPairs && lines.length >= 2) {
      result.prompt = lines.slice(0, -1).join("\n").trim();
      result.othersRaw = lastLine.trim();
    } else {
      result.prompt = text;
    }
  }

  if (!result.othersRaw && hasPairs) result.othersRaw = lastLine.trim();

  // --- KV parse (引用符で囲まれた値を考慮)
  if (result.othersRaw) {
    let i = 0;
    const text = result.othersRaw;
    while (i < text.length) {
      // キー部分を探す（":" まで）
      const colonIdx = text.indexOf(":", i);
      if (colonIdx < 0) break;
      
      const k = text.slice(i, colonIdx).trim();
      if (!k) {
        i = colonIdx + 1;
        continue;
      }
      
      // 値の開始位置
      let valStart = colonIdx + 1;
      while (valStart < text.length && (text[valStart] === " " || text[valStart] === "\t")) {
        valStart++;
      }
      
      // 値の終了位置を探す
      let valEnd = valStart;
      let inQuotes = false;
      let quoteChar = null;
      
      while (valEnd < text.length) {
        const char = text[valEnd];
        
        // 引用符の開始
        if ((char === '"' || char === "'") && !inQuotes) {
          inQuotes = true;
          quoteChar = char;
          valEnd++;
          continue;
        }
        
        // 引用符の終了
        if (inQuotes && char === quoteChar) {
          // 引用符の後をチェック
          let nextIdx = valEnd + 1;
          // スペースをスキップ
          while (nextIdx < text.length && (text[nextIdx] === " " || text[nextIdx] === "\t")) {
            nextIdx++;
          }
          // カンマまたは終端なら値の終了（引用符の位置で終了）
          if (nextIdx >= text.length || text[nextIdx] === ",") {
            valEnd++; // 引用符の位置まで
            break;
          }
          // 引用符が値の一部として扱われる場合（エスケープなど）は続行
          inQuotes = false;
          quoteChar = null;
          valEnd++;
          continue;
        }
        
        // 引用符内でない場合、", " が見つかれば値の終了
        if (!inQuotes && char === "," && valEnd + 1 < text.length && text[valEnd + 1] === " ") {
          break;
        }
        
        valEnd++;
      }
      
      // 値の抽出
      let v = text.slice(valStart, valEnd).trim();
      // 両端の引用符を除去（値が引用符で囲まれている場合）
      if (v.length >= 2 && ((v[0] === '"' && v[v.length - 1] === '"') || (v[0] === "'" && v[v.length - 1] === "'"))) {
        v = v.slice(1, -1);
      }
      
      result.kv[k] = v;
      result.kvOrdered.push({ k, v });
      
      // 次のキーの開始位置へ（", " をスキップ）
      i = valEnd;
      while (i < text.length && (text[i] === "," || text[i] === " " || text[i] === "\t")) {
        i++;
      }
    }
  }

  // --- 主要項目を抜き出して整形（表示用）
  // よく使うキー（A1111/Forge/reForgeで頻出）
  const pick = (key) => (key in result.kv ? result.kv[key] : "");
  const core = {
    Steps: pick("Steps"),
    Sampler: pick("Sampler"),
    "CFG scale": pick("CFG scale"),
    Seed: pick("Seed"),
    Size: pick("Size"),
    Model: pick("Model") || pick("Model name") || pick("Model hash"),
    VAE: pick("VAE") || pick("VAE hash") || pick("VAE name"),
    "Clip skip": pick("Clip skip"),
    "Denoising strength": pick("Denoising strength"),
    "Hires upscale": pick("Hires upscale"),
    "Hires upscaler": pick("Hires upscaler"),
  };

  // 空は消す（UIをスッキリ）
  for (const [k, v] of Object.entries(core)) {
    if (v) result.core[k] = v;
  }

  return result;
}


app.listen(PORT, HOST, () => {
  console.log(`Serving: ${ROOT_DIR}`);
  console.log(`Open (LAN): http://<YOUR_LAN_IP>:${PORT}`);
  initWatchers();
});
