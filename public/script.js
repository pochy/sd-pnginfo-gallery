const esc = (s) => (s ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const grid = document.getElementById("grid");
const foldersEl = document.getElementById("folders");
const cwd = document.getElementById("cwd");
const liveStatus = document.getElementById("liveStatus");

const promptEl = document.getElementById("prompt");
const negEl = document.getElementById("negative");
const othersEl = document.getElementById("others");
const coreFieldsEl = document.getElementById("coreFields");
const kvTableEl = document.getElementById("kvTable");
const selectedFileEl = document.getElementById("selectedFile");
const toast = document.getElementById("toast");

let currentDir = "";
let lastMeta = null;
let lastSelectedRel = null;

function showToast(msg){
  toast.textContent = msg;
  setTimeout(()=>{ if(toast.textContent===msg) toast.textContent=""; }, 1200);
}

function autosizeTextarea(el) {
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}

promptEl.addEventListener('input', () => autosizeTextarea(promptEl));
negEl.addEventListener('input', () => autosizeTextarea(negEl));

async function load(dir=""){
  currentDir = dir;
  lastSelectedRel = null;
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
    card.dataset.rel = rel;
    card.innerHTML = `
      <a href="${url}" class="img-link" rel="noopener">
        <img src="${url}" loading="lazy" alt="${esc(img.name)}"/>
      </a>
      <div class="name">${esc(img.name)}</div>
      <div class="muted">${Math.round(img.size/1024)} KB</div>
    `;
    
    card.querySelector('.img-link').addEventListener('click', (e) => {
      e.preventDefault();
      openModal(url);
    });
    
    card.addEventListener('click', (e) => {
      if (!e.target.closest('.img-link')) {
        select(rel);
      }
    });

    grid.appendChild(card);
  }
}

async function select(rel){
  if (lastSelectedRel === rel) return;

  if (lastSelectedRel) {
    const prev = grid.querySelector(`[data-rel=${JSON.stringify(lastSelectedRel)}]`);
    if(prev) prev.classList.remove("selected");
  }

  const card = grid.querySelector(`[data-rel=${JSON.stringify(rel)}]`);
  if(card) card.classList.add("selected");

  lastSelectedRel = rel;

  selectedFileEl.textContent = rel;
  lastMeta = null;
  promptEl.value = ""; autosizeTextarea(promptEl);
  negEl.value = ""; autosizeTextarea(negEl);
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

  promptEl.value = data.parsed?.prompt ?? ""; autosizeTextarea(promptEl);
  negEl.value = data.parsed?.negative ?? ""; autosizeTextarea(negEl);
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

// --- Modal and Navigation Logic ---
const modal = document.getElementById('modal');
const modalImg = document.getElementById('modal-img');
const modalClose = modal.querySelector('.modal-close');
const modalNavPrev = modal.querySelector('.modal-nav.prev');
const modalNavNext = modal.querySelector('.modal-nav.next');

function openModal(imgUrl) {
  modal.style.display = 'flex';
  modalImg.src = imgUrl;
}
function closeModal() {
  modal.style.display = 'none';
  modalImg.src = "";
}

function navigate(direction) {
  const allCards = Array.from(grid.querySelectorAll('.card'));
  if (!allCards.length) return;

  const allRels = allCards.map(card => card.dataset.rel);
  const currentIndex = lastSelectedRel ? allRels.indexOf(lastSelectedRel) : -1;
  
  let nextIndex = currentIndex;

  if (direction === 'prev') {
    if (currentIndex > 0) {
      nextIndex = currentIndex - 1;
    } else { // Loop to the end
      nextIndex = allRels.length - 1;
    }
  } else { // 'next'
    if (currentIndex < allRels.length - 1) {
      nextIndex = currentIndex + 1;
    } else { // Loop to the beginning
      nextIndex = 0;
    }
  }
  
  if (currentIndex === -1) {
    nextIndex = direction === 'prev' ? allRels.length - 1 : 0;
  }

  if (nextIndex !== -1 && nextIndex !== currentIndex) {
    const nextRel = allRels[nextIndex];
    select(nextRel);
    
    const isModalOpen = modal.style.display !== 'none';
    const nextCard = allCards[nextIndex];

    if (isModalOpen) {
      const nextUrl = nextCard.querySelector('.img-link').href;
      modalImg.src = nextUrl;
    } else {
      nextCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

// Event Listeners
modalClose.addEventListener('click', closeModal);
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeModal();
});
modalNavPrev.addEventListener('click', (e) => {
  e.stopPropagation();
  navigate('prev');
});
modalNavNext.addEventListener('click', (e) => {
  e.stopPropagation();
  navigate('next');
});

document.addEventListener('keydown', (e) => {
  // Close modal on Escape
  if (e.key === 'Escape' && modal.style.display !== 'none') {
    closeModal();
    return;
  }

  // If user is typing, do nothing
  if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
    return;
  }

  // Open modal on Enter
  if (e.key === 'Enter' && modal.style.display === 'none' && lastSelectedRel) {
    e.preventDefault();
    const selectedCard = grid.querySelector(`[data-rel=${JSON.stringify(lastSelectedRel)}]`);
    if (selectedCard) {
      const imgLink = selectedCard.querySelector('.img-link');
      if (imgLink) {
        openModal(imgLink.href);
      }
    }
    return;
  }

  // Keyboard navigation
  if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    navigate(e.key === 'ArrowLeft' ? 'prev' : 'next');
  }
});
// --- End Modal and Navigation Logic ---

let evtSource = null;
let autoReloadTimer = null;

function scheduleAutoReload(){
  if (autoReloadTimer) return;
  autoReloadTimer = setTimeout(()=>{
    autoReloadTimer = null;
    load(currentDir);
  }, 400);
}

function connectEventStream(){
  if (evtSource) evtSource.close();
  liveStatus.textContent = "Live: connecting...";
  try {
    evtSource = new EventSource("/api/events");
  } catch (e) {
    liveStatus.textContent = "Live: not supported";
    return;
  }
  evtSource.onopen = ()=>{
    liveStatus.textContent = "Live reload on";
  };
  evtSource.onmessage = (ev)=>{
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === "change") scheduleAutoReload();
    } catch (e) {
      scheduleAutoReload();
    }
  };
  evtSource.onerror = ()=>{
    liveStatus.textContent = "Live: reconnecting...";
  };
}

connectEventStream();
load("");
