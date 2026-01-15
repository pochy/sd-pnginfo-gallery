const esc = (s) => (s ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const grid = document.getElementById("grid");
const foldersEl = document.getElementById("folders");
const cwd = document.getElementById("cwd");

const promptEl = document.getElementById("prompt");
const negEl = document.getElementById("negative");
const othersEl = document.getElementById("others");
const coreFieldsEl = document.getElementById("coreFields");
const kvTableEl = document.getElementById("kvTable");
const selectedFileEl = document.getElementById("selectedFile");
const toast = document.getElementById("toast");

let currentDir = "";
let lastMeta = null;

function showToast(msg){
  toast.textContent = msg;
  setTimeout(()=>{ if(toast.textContent===msg) toast.textContent=""; }, 1200);
}

async function load(dir=""){
  currentDir = dir;
  const res = await fetch("/api/list?dir=" + encodeURIComponent(dir));
  const data = await res.json();
  cwd.textContent = "dir: /" + data.dir;

  // folders
  foldersEl.innerHTML = "";
  if (data.dir) {
    const parentBtn = document.createElement("a");
    parentBtn.className = "pill";
    parentBtn.textContent = "⬅ parent";
    parentBtn.href = "#";
    parentBtn.onclick = (e)=>{ e.preventDefault(); load(data.parent === "." ? "" : data.parent); };
    foldersEl.appendChild(parentBtn);
  }
  for (const f of data.folders){
    const a = document.createElement("a");
    a.className = "pill";
    a.textContent = "📁 " + f;
    a.href = "#";
    a.onclick = (e)=>{ e.preventDefault(); load((data.dir ? data.dir + "/" : "") + f); };
    foldersEl.appendChild(a);
  }

  // images grid
  grid.innerHTML = "";
  for (const img of data.images){
    const rel = (data.dir ? data.dir + "/" : "") + img.name;
    const url = "/files/" + rel.split("/").map(encodeURIComponent).join("/");
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <a href="${url}" target="_blank" rel="noopener">
        <img src="${url}" loading="lazy" alt="${esc(img.name)}"/>
      </a>
      <div class="name">${esc(img.name)}</div>
      <div class="muted">${Math.round(img.size/1024)} KB</div>
    `;
    card.onclick = (e)=>{ 
      // clicking inside the link should open image; otherwise load meta
      if (e.target.tagName.toLowerCase() !== "a") select(rel);
    };
    grid.appendChild(card);
  }
}

async function select(rel){
  selectedFileEl.textContent = rel;
  lastMeta = null;
  promptEl.value = "";
  negEl.value = "";
  othersEl.value = "";
  coreFieldsEl.innerHTML = "";
  kvTableEl.innerHTML = "";

  const res = await fetch("/api/meta?file=" + encodeURIComponent(rel));
  const data = await res.json();

  if (!data.parameters){
    showToast("No 'parameters' found in PNG chunks.");
    return;
  }
  lastMeta = data;

  promptEl.value = data.parsed?.prompt ?? "";
  negEl.value = data.parsed?.negative ?? "";
  othersEl.value = data.parsed?.othersRaw ?? "";

  const parsed = data.parsed || {};
  const core = parsed.core || {};
  const kvOrdered = parsed.kvOrdered || [];

  // Core fields render
  coreFieldsEl.innerHTML = "";
  const coreKeys = Object.keys(core);
  if (coreKeys.length === 0) {
    coreFieldsEl.innerHTML = '<div class="muted">No core fields</div>';
  } else {
    for (const k of coreKeys) {
      const v = core[k] ?? "";
      const wrap = document.createElement("div");
      wrap.className = "field";
      wrap.innerHTML = `
        <label>${esc(k)}</label>
        <input data-core-key="${esc(k)}" value="${esc(v)}" />
      `;
      coreFieldsEl.appendChild(wrap);
    }
  }

  // KV table render (coreに含まれないキーだけ)
  const coreSet = new Set(coreKeys);
  const othersKv = kvOrdered.filter(({k}) => !coreSet.has(k));

  if (othersKv.length === 0) {
    kvTableEl.innerHTML = '<div class="muted" style="padding:10px;">No other keys</div>';
  } else {
    kvTableEl.innerHTML = `
      <table>
        <tbody>
          ${othersKv.map(({k,v}) => `
            <tr>
              <td class="k">${esc(k)}</td>
              <td class="v">${esc(v)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
  }

  showToast("Loaded PNGInfo.");
}

async function copyText(text){
  await navigator.clipboard.writeText(text);
  showToast("Copied!");
}

document.getElementById("reload").onclick = ()=> load(currentDir);

document.querySelectorAll("[data-copy]").forEach(btn=>{
  btn.onclick = ()=>{
    const t = btn.getAttribute("data-copy");
    if (t === "prompt") return copyText(promptEl.value);
    if (t === "negative") return copyText(negEl.value);
    if (t === "others") return copyText(othersEl.value);
  };
});

function getCoreLines(){
  const inputs = coreFieldsEl.querySelectorAll("input[data-core-key]");
  const lines = [];
  inputs.forEach(inp=>{
    const k = inp.getAttribute("data-core-key");
    const v = inp.value.trim();
    if (v) lines.push(`${k}: ${v}`);
  });
  return lines;
}

document.getElementById("copyCore").onclick = ()=>{
  const lines = getCoreLines();
  if (!lines.length) return showToast("No core fields.");
  copyText(lines.join("\n"));
};

document.getElementById("copyKv").onclick = ()=>{
  if (!lastMeta?.parsed?.kvOrdered) return showToast("Select a PNG first.");
  const coreKeys = new Set(Object.keys(lastMeta.parsed.core || {}));
  const lines = (lastMeta.parsed.kvOrdered || [])
    .filter(({k}) => !coreKeys.has(k))
    .map(({k,v}) => `${k}: ${v}`);
  if (!lines.length) return showToast("No other keys.");
  copyText(lines.join("\n"));
};

document.getElementById("copyAll").onclick = ()=>{
  if (!lastMeta?.parameters) return showToast("Select a PNG first.");
  // A1111の貼り付けに近い形：prompt + negative + params
  const p = promptEl.value.trim();
  const n = negEl.value.trim();
  const o = othersEl.value.trim();
  const out = [p, n ? ("Negative prompt: " + n) : "", o].filter(Boolean).join("\n");
  copyText(out);
};

load("");
