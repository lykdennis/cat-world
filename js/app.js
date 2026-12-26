import { WORLD } from "./data.js";
import * as L from "./logic.js";
import { initSync, signIn, pushState, savePushSubscription, syncConfigured } from "./sync.js";

const VERSION = "v2.0";
const LS_KEY = "cat-world-state-v1";
const $ = (s) => document.querySelector(s);
const today = () => L.dateKey(new Date());

let state = load();
function load() {
  try { return { ...L.emptyState(), ...JSON.parse(localStorage.getItem(LS_KEY) || "{}") }; }
  catch { return L.emptyState(); }
}
function save() {
  localStorage.setItem(LS_KEY, JSON.stringify(state));
  pushState(state);
}
function mergeRemote(remote) {
  const byId = (a, b) => { const m = new Map(a.map((x) => [x.id, x])); for (const x of b || []) if (!m.has(x.id)) m.set(x.id, x); return [...m.values()]; };
  state.checkins = byId(state.checkins, remote.checkins);
  state.hearts = byId(state.hearts, remote.hearts);
  const fk = (f) => `${f.week}|${f.person}|${f.slot}`;
  const fm = new Map(state.freezesUsed.map((f) => [fk(f), f]));
  for (const f of remote.freezesUsed || []) if (!fm.has(fk(f))) fm.set(fk(f), f);
  state.freezesUsed = [...fm.values()];
  state.pauseWeeks = [...new Set([...state.pauseWeeks, ...(remote.pauseWeeks || [])])];
  for (const [k, v] of Object.entries(remote.joinedAt || {}))
    if (!state.joinedAt[k] || v < state.joinedAt[k]) state.joinedAt[k] = v;
  localStorage.setItem(LS_KEY, JSON.stringify(state));
  render();
  toast("收到對方嘅更新 🐾");
}

// ---------- world scene ----------
const SHOPS = [
  { name: "琴行", x: 90, y: 110, w: 330, color: "#b7a6d9", awning: "#8f7cc0", step: 17 },
  { name: "花店", x: 110, y: 380, w: 430, color: "#f6c6d3", awning: "#e58aa5", step: 0 },
  { name: "水果店", x: 640, y: 120, w: 340, color: "#f9d976", awning: "#f2a65a", step: 5 },
  { name: "改衣店", x: 980, y: 350, w: 460, color: "#a8d8c8", awning: "#6fb598", step: 5 },
  { name: "廁板 · 水喉店", x: 100, y: 740, w: 380, color: "#a9c7e8", awning: "#6f97c4", step: 21 },
  { name: "藥材店", x: 610, y: 700, w: 330, color: "#d9b48f", awning: "#b07d4f", step: 19 },
  { name: "肉檔", x: 1040, y: 700, w: 450, color: "#f2a9a2", awning: "#d96a5f", step: 13 },
];
function shopSvg(s) {
  const stripes = Array.from({ length: 8 }, (_, i) =>
    `<rect x="${s.x + i * s.w / 8}" y="${s.y + 58}" width="${s.w / 16}" height="34" fill="#fff8ec" opacity=".55"/>`).join("");
  return `<g class="shop" data-step="${s.step}">
    <rect x="${s.x}" y="${s.y + 60}" width="${s.w}" height="210" rx="14" fill="${s.color}"/>
    <rect x="${s.x + 26}" y="${s.y + 118}" width="${s.w - 52}" height="118" rx="10" fill="#fffaf0" opacity=".85"/>
    <rect x="${s.x - 12}" y="${s.y + 52}" width="${s.w + 24}" height="40" rx="12" fill="${s.awning}"/>${stripes}
    <rect x="${s.x + s.w / 2 - 105}" y="${s.y}" width="210" height="52" rx="14" fill="#fffaf0" stroke="${s.awning}" stroke-width="4"/>
    <text x="${s.x + s.w / 2}" y="${s.y + 37}" text-anchor="middle" font-size="30" font-weight="800" fill="#5b4636">${s.name}</text>
  </g>`;
}
function envSvg(kind) {
  switch (kind) {
    case "scratch": return `<g data-env="1"><rect x="415" y="585" width="16" height="85" rx="7" fill="#c9a06c"/><ellipse cx="423" cy="588" rx="34" ry="12" fill="#e5c896"/></g>`;
    case "house": return `<g data-env="3"><path d="M560 700 L640 615 L720 700 Z" fill="#d96a5f"/><rect x="578" y="695" width="124" height="95" rx="10" fill="#f6d7a8"/><path d="M615 790 v-48 a25 25 0 0 1 50 0 v48 Z" fill="#8a5a3b"/></g>`;
    case "pond": return `<g data-env="5"><ellipse cx="760" cy="520" rx="150" ry="58" fill="#a8d8ea"/><ellipse cx="715" cy="505" rx="60" ry="18" fill="#cdeefb"/></g>`;
    case "flowers": return `<g data-env="7">${Array.from({ length: 26 }, (_, i) => { const x = 90 + (i * 173) % 1420, y = 640 + (i * 97) % 320; return `<circle cx="${x}" cy="${y}" r="9" fill="${["#f6a8c1", "#f9d976", "#c3a6e8"][i % 3]}"/><circle cx="${x}" cy="${y}" r="3.5" fill="#fff6d8"/>`; }).join("")}</g>`;
    case "forest": return `<g data-env="9">${[[60, 300], [1500, 240], [1420, 330], [90, 660], [1520, 640]].map(([x, y]) => `<rect x="${x - 9}" y="${y}" width="18" height="80" fill="#8a5a3b"/><circle cx="${x}" cy="${y - 42}" r="62" fill="#7fb069"/><circle cx="${x - 42}" cy="${y - 8}" r="42" fill="#95c47f"/><circle cx="${x + 42}" cy="${y - 8}" r="42" fill="#6da357"/>`).join("")}</g>`;
    case "tree": return `<g data-env="11"><rect x="905" y="470" width="20" height="190" rx="9" fill="#c9a06c"/><rect x="845" y="520" width="140" height="18" rx="9" fill="#e5c896"/><rect x="860" y="440" width="110" height="18" rx="9" fill="#e5c896"/><circle cx="915" cy="425" r="26" fill="#f6c6d3"/></g>`;
    case "market": return `<g data-env="13"><rect x="1245" y="838" width="215" height="86" rx="12" fill="#eef4f6" stroke="#b9ccd4" stroke-width="4"/><rect x="1245" y="838" width="215" height="20" rx="10" fill="#d7e6ec"/><text x="1352" y="890" text-anchor="middle" font-size="21" fill="#7d99a6">凍櫃 ❄</text></g>`;
    case "lookout": return `<g data-env="23"><path d="M330 470 L435 350 L545 470 Z" fill="#b8b2a7"/><path d="M385 410 L435 350 L490 410 Z" fill="#cfc9bc"/></g>`;
    case "lake": return `<g data-env="25"><ellipse cx="790" cy="640" rx="230" ry="72" fill="#8fcbe8"/><ellipse cx="720" cy="618" rx="95" ry="24" fill="#cdeefb"/></g>`;
    default: return "";
  }
}
function buildScene() {
  const grass = Array.from({ length: 90 }, (_, i) => {
    const x = (i * 211) % 1600, y = 300 + (i * 137) % 680;
    return `<path d="M${x} ${y} q4 -22 10 -30 M${x + 10} ${y} q0 -24 -6 -34" stroke="#8fbf72" stroke-width="4" fill="none" stroke-linecap="round"/>`;
  }).join("");
  $("#scene").innerHTML = `
    <defs><linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d9edbe"/><stop offset="1" stop-color="#a9d68f"/></linearGradient></defs>
    <rect width="1600" height="1000" fill="url(#ground)"/>
    <path d="M0 620 Q450 540 800 620 T1600 600 L1600 700 Q1100 760 700 700 T0 730 Z" fill="#e9dcbc" opacity=".8"/>
    ${grass}
    <ellipse cx="330" cy="640" rx="210" ry="62" fill="#f3e5c3"/>
    ${[[210,300],[760,330],[1260,300],[520,880],[980,900],[1480,520],[90,900]].map(([x,y])=>`<rect x="${x-8}" y="${y}" width="16" height="66" fill="#8a5a3b"/><circle cx="${x}" cy="${y-36}" r="54" fill="#86b96e"/><circle cx="${x-38}" cy="${y-6}" r="36" fill="#9cc983"/><circle cx="${x+38}" cy="${y-6}" r="36" fill="#76a95e"/>`).join("")}
    ${SHOPS.map(shopSvg).join("")}
    ${WORLD.env.map((e) => envSvg(e.kind)).join("")}
    <g id="deco"></g>`;
}

// ---------- rendering ----------
const milestoneSteps = [...new Set([...WORLD.cats.map((c) => c.step), ...WORLD.env.map((e) => e.step)])].sort((a, b) => a - b);
function steps() { return L.progressSteps(state, today()); }
function rareVisible(cat) {
  if (!cat.rare) return true;
  const d = new Date(); const seed = d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate();
  const h = [...cat.code].reduce((s, ch) => s + ch.charCodeAt(0), seed);
  return h % 3 !== 0; // occasional appearances
}
function render() {
  const st = steps(), wk = L.weekKey(today()), ws = L.weekState(state, wk);
  $("#version").textContent = VERSION + (syncConfigured ? "" : " · 本機模式");
  $("#flame-n").textContent = L.flameWeeks(state, today());
  const next = L.nextMilestone(st, milestoneSteps);
  $("#lamps").innerHTML = L.PEOPLE.map((p) =>
    `<span class="lamp ${ws.per[p].done ? "lit" : ""}">${ws.per[p].done ? "🏮" : "🕯️"} ${L.PERSON_LABEL[p]}</span>`).join("");

  // arrival detection
  if (st > state.lastSeenStep) {
    const fresh = WORLD.cats.filter((c) => c.step > state.lastSeenStep && c.step <= st);
    for (const c of fresh) if (!state.joinedAt[c.code]) state.joinedAt[c.code] = today();
    if (fresh.length) {
      $("#arrival").textContent = "🎉 有新朋友嚟咗貓咪世界！㩒下佢打個招呼啦";
      $("#arrival").classList.remove("hidden");
      setTimeout(() => $("#arrival").classList.add("hidden"), 9000);
    }
    state.lastSeenStep = st; save();
  }

  // shops + env reveal
  document.querySelectorAll(".shop").forEach((g) => {
    g.style.display = st >= +g.dataset.step ? "" : "none";
  });
  document.querySelectorAll("[data-env]").forEach((g) => {
    g.style.display = st >= +g.dataset.env ? "" : "none";
  });
  // decorations from extras: little flowers accumulate
  const deco = Math.min(L.decorations(state, today()), 48);
  $("#deco").innerHTML = Array.from({ length: deco }, (_, i) => {
    const x = 70 + (i * 331) % 1460, y = 330 + (i * 179) % 620;
    return `<g><circle cx="${x}" cy="${y}" r="10" fill="${["#f6a8c1", "#f9d976", "#ffffff"][i % 3]}"/><circle cx="${x}" cy="${y}" r="4" fill="#f2a65a"/></g>`;
  }).join("");

  syncAgents(WORLD.cats.filter((c) => st >= c.step && rareVisible(c)));
  renderProgress(ws, st, next);
  renderWeekbar(ws);
  renderPhase();
}
function renderWeekbar(ws) {
  $("#weekbar").innerHTML = L.PEOPLE.map((p) => {
    const w = ws.per[p];
    const slot = (done, label, cls = "") => `<div class="slot ${cls} ${done ? "done" : ""}">${done ? "✅" : "○"} ${label}</div>`;
    return `<div class="person-week"><button class="who" data-history="${p}" title="睇運動紀錄">${L.PERSON_LABEL[p]}${state.me === p ? "（我）" : ""}${ws.paused ? " · 暫停中" : ""} 📋</button>
      <div class="slots">${slot(w.free >= 1, "自由 10分")}${slot(w.free >= 2, "自由 10分")}${slot(w.run >= 1, "跑步 30分", "run")}</div></div>`;
  }).join("");
}
function renderProgress(ws, st, next) {
  const done = ws.slotsDone, total = 6;
  const nextCat = next === null ? null : WORLD.cats.find((c) => c.step === next);
  const endIcon = next === null ? "🎉"
    : nextCat ? `<img src="img/sprites/${nextCat.code}-idle.png" alt="">` : "🌿";
  const label = ws.paused ? "今個星期暫停中 🌿"
    : next === null ? `今週 ${done}/${total} · 世界完整喇`
    : `今週 ${done}/${total} · 完成解鎖新驚喜`;
  const dt = L.decorationTrack(state, today());
  $("#progress").innerHTML = `
    <div class="prog-row"><span class="prog-label">${label}</span>
      <div class="prog-track"><div class="prog-fill" style="width:${done / total * 100}%"></div></div>
      <span class="prog-end">${endIcon}</span></div>
    <div class="prog-row"><span class="prog-label">超額裝飾 🌸 Lv.${dt.level} · 再 ${dt.need} 次超額升級</span>
      <div class="prog-track"><div class="prog-fill deco" style="width:${dt.into / 3 * 100}%"></div></div>
      <span class="prog-end">🌸</span></div>`;
}
const TYPE_LABEL = { run: "🏃 跑步", stretch: "🧘 拉筋", baduanjin: "☯️ 八段錦", yoga: "🌿 Yoga", walk: "🚶 行路", other: "💪 其他" };
const KIND_LABEL = { run: ["跑步格", "run"], free: ["自由格", "free"], extra: ["超額 🌸", "extra"], sub: ["未計格", ""] };
function openHistory(person) {
  const h = L.historyFor(state, person, today());
  const rows = h.entries.map((e) => {
    const [kl, kc] = KIND_LABEL[e.kind];
    return `<div class="hist-row"><div class="hd">${e.date.slice(5)}</div>
      <div class="ht">${TYPE_LABEL[e.type] || e.type} · ${e.minutes} 分鐘</div>
      <span class="hist-kind ${kc}">${kl}</span></div>`;
  }).join("");
  $("#history-detail").innerHTML = `
    <h2>${L.PERSON_LABEL[person]}嘅運動紀錄 📋</h2>
    <div class="hist-head">
      <div class="hist-stat"><b>${h.sessions}</b><span>總次數</span></div>
      <div class="hist-stat"><b>${h.totalMinutes}</b><span>總分鐘</span></div>
      <div class="hist-stat"><b>${h.completedWeeks.length}</b><span>完成週數 🔥</span></div>
    </div>
    ${rows || `<div class="hist-empty">仲未有紀錄 🐱<br>做完運動㩒「我做咗」打卡啦</div>`}`;
  openSheet("#sheet-history");
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-history]");
  if (b) openHistory(b.dataset.history);
});
function renderPhase() {
  const h = new Date().getHours();
  const phase = $("#phase");
  if (h >= 19 || h < 6) phase.style.background = "linear-gradient(rgba(30,40,90,.42), rgba(30,40,90,.30))";
  else if (h >= 17) phase.style.background = "linear-gradient(rgba(255,150,80,.20), rgba(255,180,90,.12))";
  else if (h < 9) phase.style.background = "linear-gradient(rgba(255,230,170,.16), rgba(255,255,255,0))";
  else phase.style.background = "transparent";
}

// ---------- living cats engine ----------
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TRAITS = {
  c07: { sleep: .18, play: .25, radius: 200, speed: 46 },              // 小金 curious
  c03: { sleep: .15, play: .3, radius: 310, speed: 58 },               // 麒麟仔 patrol/mouser
  c11: { sleep: .62, play: .04, radius: 110, speed: 26 },              // 細金 sleepy
  c05: { sleep: .2, play: .05, radius: 330, speed: 44 },               // 大金 king patrol
  c09: { sleep: .3, play: .12, radius: 150, speed: 34 },               // Baby quiet
  c02: { sleep: .12, play: .5, radius: 300, speed: 78 },               // 波間 kid
  c12: { sleep: .1, play: .55, radius: 340, speed: 88 },               // niuniu kid
  c04: { sleep: .12, play: .35, radius: 460, speed: 66 },              // miumiu explorer
  c10: { sleep: .58, play: .03, radius: 90, speed: 24 },               // 波子 lazy
  c06: { sleep: .25, play: .05, radius: 130, speed: 38 },              // 大王 timid
  c13: { sleep: .3, play: .18, radius: 200, speed: 48 },               // 丁丁 foodie
  c08: { sleep: .28, play: .3, radius: 210, speed: 52 },               // 雪爪 rolling
  c01: { sleep: .3, play: .12, radius: 150, speed: 40 },               // 蕃薯 shy
};
const PAIRS = [
  ["c07", "c03", "follow"], ["c02", "c12", "chase"], ["c12", "c03", "chase"],
  ["c09", "c02", "cuddle"], ["c06", "c10", "stick"], ["c09", "c04", "cuddle"],
  ["c12", "c07", "chase"], ["c11", "c05", "cuddle"],
];
let agents = new Map();
let agentSig = "";
let nextPairAt = performance.now() + 6000;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function setPose(a, pose) {
  if (a.pose === pose) return;
  a.pose = pose;
  a.img.src = `img/sprites/${a.cat.code}-${pose}.png`;
  a.zzz.style.display = pose === "sleep" ? "" : "none";
}
function place(a) {
  a.el.style.left = a.x + "px";
  a.el.style.top = a.y + "px";
  a.el.style.zIndex = Math.round(a.y);
}
function syncAgents(cats) {
  const sig = cats.map((c) => c.code).join(",");
  if (sig === agentSig) return;
  agentSig = sig;
  const old = agents; agents = new Map();
  const box = $("#cats"); box.innerHTML = "";
  for (const cat of cats) {
    const el = document.createElement("div");
    el.className = "cat";
    el.style.width = cat.size * 0.92 + "px";
    el.innerHTML = `<div class="shadow"></div><img alt=""><span class="zzz" style="display:none">💤</span><span class="tag">${cat.name}</span>`;
    box.appendChild(el);
    const prev = old.get(cat.code);
    const a = prev || {
      cat, x: cat.x + rnd(-40, 40), y: cat.y + rnd(-16, 16),
      tx: cat.x, ty: cat.y, state: "idle", until: 0, pose: "", flip: 1, pair: null, phase: rnd(0, 9),
    };
    a.cat = cat; a.el = el; a.img = el.querySelector("img"); a.zzz = el.querySelector(".zzz");
    a.pose = ""; setPose(a, reducedMotion ? "sit" : "idle");
    el.addEventListener("click", () => tapCat(a));
    agents.set(cat.code, a); place(a);
  }
  ensureButterfly();
}
function ensureButterfly() {
  if ($("#butterfly")) return;
  const b = document.createElement("div");
  b.id = "butterfly"; b.textContent = "🦋";
  $("#fx").appendChild(b);
}
const butterfly = { x: 800, y: 430, tx: 900, ty: 400, until: 0 };
function hearts(x, y, n = 3) {
  const fx = $("#fx");
  for (let i = 0; i < n; i++) {
    const h = document.createElement("div");
    h.className = "heart-pop"; h.textContent = ["💗", "💛", "✨"][i % 3];
    h.style.left = (x + rnd(-42, 42)) + "px";
    h.style.top = (y - rnd(70, 120)) + "px";
    h.style.animationDelay = (i * 0.14) + "s";
    fx.appendChild(h);
    setTimeout(() => h.remove(), 1700);
  }
}
let lastDragEnd = 0;
function tapCat(a) {
  if (Date.now() - lastDragEnd < 220) return;
  a.state = "react"; a.until = performance.now() + 1250; a.pair = null;
  setPose(a, "play");
  a.el.classList.remove("react"); void a.el.offsetWidth; a.el.classList.add("react");
  hearts(a.x, a.y, a.cat.code === "c02" ? 5 : 3);
  setTimeout(() => { if (a.state === "react") { a.state = "idle"; a.until = 0; } }, 1250);
  setTimeout(() => openCat(a.cat), 720);
}
function homeTarget(a) {
  const t = TRAITS[a.cat.code] || { radius: 200 };
  return {
    x: clamp(a.cat.x + rnd(-t.radius, t.radius), 70, 1530),
    y: clamp(a.cat.y + rnd(-t.radius * 0.42, t.radius * 0.42), 300, 965),
  };
}
function choose(a, now) {
  const t = TRAITS[a.cat.code] || { sleep: .2, play: .2, radius: 200, speed: 48 };
  const night = new Date().getHours() >= 22 || new Date().getHours() < 6;
  const r = Math.random();
  a.pair = null;
  if (r < t.sleep + (night ? 0.3 : 0)) {
    a.state = "sleep"; setPose(a, "sleep"); a.until = now + rnd(9000, 22000);
  } else if (r < t.sleep + t.play && Math.random() < 0.55) {
    a.state = "chase-bug"; a.until = now + rnd(4500, 8000);
  } else if (r < 0.78) {
    const tgt = homeTarget(a); a.tx = tgt.x; a.ty = tgt.y;
    a.state = "walk"; a.until = now + 14000;
  } else {
    a.state = Math.random() < 0.6 ? "sit" : "idle";
    setPose(a, a.state); a.until = now + rnd(3500, 8000);
  }
}
function moveToward(a, tx, ty, speed, dt) {
  const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
  if (d < 6) return true;
  const step = Math.min(d, speed * dt);
  a.x += dx / d * step; a.y += dy / d * step;
  if (Math.abs(dx) > 4) a.flip = dx < 0 ? -1 : 1;
  return d - step < 8;
}
function startPair(now) {
  const options = PAIRS.filter(([x, y]) => agents.has(x) && agents.has(y)
    && !agents.get(x).pair && !agents.get(y).pair
    && agents.get(x).state !== "sleep" && agents.get(y).state !== "sleep"
    && agents.get(x).state !== "react" && agents.get(y).state !== "react");
  if (!options.length) return;
  const [xc, yc, mode] = options[Math.floor(Math.random() * options.length)];
  const a = agents.get(xc), b = agents.get(yc);
  const pair = { a, b, mode, until: now + rnd(9000, 15000), phase: "meet" };
  a.pair = pair; b.pair = pair; a.state = "pair"; b.state = "pair";
  if (mode === "chase") { pair.phase = "chase"; }
}
function tickPair(a, now, dt) {
  const p = a.pair; if (!p) return;
  const other = p.a === a ? p.b : p.a;
  const t = TRAITS[a.cat.code] || { speed: 50 };
  if (now > p.until) { a.pair = null; a.until = 0; return; }
  if (p.mode === "chase") {
    if (a === p.a) { // chaser
      setPose(a, Math.hypot(other.x - a.x, other.y - a.y) < 95 ? "play" : "walk");
      moveToward(a, other.x, other.y, t.speed * 1.65, dt);
    } else { // fleer darts to new spots
      if (!a.flee || Math.hypot(a.flee.x - a.x, a.flee.y - a.y) < 30)
        a.flee = homeTarget(a);
      setPose(a, "walk");
      moveToward(a, a.flee.x, a.flee.y, t.speed * 1.5, dt);
    }
    return;
  }
  // follow / cuddle / stick: gather, then sit together
  const anchor = p.mode === "stick" ? p.b : p.a;
  if (a === anchor && p.mode !== "follow") {
    if (p.phase === "meet") { setPose(a, "sit"); }
    return;
  }
  const tx = other.x + (a.x < other.x ? -58 : 58), ty = other.y + 4;
  const arrived = moveToward(a, tx, ty, t.speed * 1.25, dt);
  if (arrived || Math.hypot(tx - a.x, ty - a.y) < 26) {
    setPose(a, Math.random() < 0.002 ? "play" : "sit");
    a.flip = other.x < a.x ? -1 : 1;
    if (Math.random() < dt * 0.14) hearts((a.x + other.x) / 2, Math.min(a.y, other.y), 1);
    if (p.mode === "follow" && a === p.b && Math.random() < dt * 0.05) {
      const tgt = homeTarget(a); a.tx = tgt.x; a.ty = tgt.y; p.phase = "lead";
    }
  } else setPose(a, "walk");
  if (p.mode === "follow" && a === p.b && p.phase === "lead") {
    setPose(a, "walk");
    if (moveToward(a, a.tx, a.ty, t.speed, dt)) p.phase = "meet";
  }
}
let lastTick = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastTick) / 1000); lastTick = now;
  if (document.hidden || reducedMotion || !agents.size) return;
  // butterfly wander
  if (now > butterfly.until) {
    butterfly.tx = rnd(140, 1460); butterfly.ty = rnd(320, 760);
    butterfly.until = now + rnd(2600, 5200);
  }
  const bd = Math.hypot(butterfly.tx - butterfly.x, butterfly.ty - butterfly.y) || 1;
  butterfly.x += (butterfly.tx - butterfly.x) / bd * 62 * dt;
  butterfly.y += (butterfly.ty - butterfly.y) / bd * 62 * dt + Math.sin(now / 240) * 26 * dt;
  const bel = $("#butterfly");
  if (bel) { bel.style.left = butterfly.x + "px"; bel.style.top = butterfly.y + "px"; }

  if (now > nextPairAt) { startPair(now); nextPairAt = now + rnd(7000, 14000); }
  const king = agents.get("c05");
  for (const a of agents.values()) {
    const t = TRAITS[a.cat.code] || { speed: 48 };
    if (a.state === "react") { /* hold pose */ }
    else if (a.pair) tickPair(a, now, dt);
    else if (king && a !== king && a.state !== "sleep"
      && Math.hypot(king.x - a.x, king.y - a.y) < 215 && king.state === "walk") {
      // yield to the king
      const away = Math.atan2(a.y - king.y, a.x - king.x);
      setPose(a, "walk");
      moveToward(a, clamp(a.x + Math.cos(away) * 180, 70, 1530),
        clamp(a.y + Math.sin(away) * 90, 300, 965), t.speed * 1.35, dt);
    }
    else if (now > a.until) choose(a, now);
    else if (a.state === "walk") {
      setPose(a, "walk");
      if (moveToward(a, a.tx, a.ty, t.speed, dt)) a.until = 0;
    } else if (a.state === "chase-bug") {
      setPose(a, Math.hypot(butterfly.x - a.x, butterfly.y - a.y) < 85 ? "play" : "walk");
      moveToward(a, butterfly.x, butterfly.y + 46, t.speed * 1.55, dt);
    }
    // walk bob / breathing
    const walking = a.pose === "walk";
    const bob = walking ? Math.abs(Math.sin(now / 128 + a.phase)) * -7 : Math.sin(now / 900 + a.phase) * 1.6;
    const tilt = walking ? Math.sin(now / 128 + a.phase) * 2.4 : 0;
    if (a.state !== "react") {
      // walk sprites face left (except c03); front poses never mirror (markings!)
      const facing = a.cat.code === "c03" ? 1 : -1;
      const sx = a.pose === "walk" || a.pose === "play" ? a.flip * facing : 1;
      a.img.style.transform = `translateY(${bob}px) rotate(${tilt}deg) scaleX(${sx})`;
      a.el.style.setProperty("--flip", sx);
    }
    place(a);
  }
}
requestAnimationFrame(tick);


// ---------- pan / zoom ----------
const view = { x: 0, y: 0, k: 1 };
function applyView() { $("#world").style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; }
function fitView() {
  const vp = $("#viewport").getBoundingClientRect();
  view.k = Math.max(vp.width / 1600, vp.height / 1000) * 1.02;
  view.x = (vp.width - 1600 * view.k) / 2;
  view.y = (vp.height - 1000 * view.k) / 2;
  applyView();
}
function initPanZoom() {
  const vp = $("#viewport"); const pointers = new Map();
  let lastDist = 0, moved = false;
  vp.addEventListener("pointerdown", (e) => { pointers.set(e.pointerId, [e.clientX, e.clientY]); moved = false; });
  vp.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    const [px, py] = pointers.get(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) {
      const dx = e.clientX - px, dy = e.clientY - py;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      view.x += dx; view.y += dy; applyView();
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
      if (lastDist) {
        const cx = (pts[0][0] + pts[1][0]) / 2, cy = (pts[0][1] + pts[1][1]) / 2;
        const rect = vp.getBoundingClientRect();
        const mx = cx - rect.left, my = cy - rect.top;
        const k2 = Math.min(2.4, Math.max(0.25, view.k * dist / lastDist));
        view.x = mx - (mx - view.x) * k2 / view.k;
        view.y = my - (my - view.y) * k2 / view.k;
        view.k = k2; moved = true; applyView();
      }
      lastDist = dist;
    }
  });
  const end = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) lastDist = 0; if (moved) lastDragEnd = Date.now(); };
  vp.addEventListener("pointerup", end);
  vp.addEventListener("pointercancel", end);
  vp.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = vp.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const k2 = Math.min(2.4, Math.max(0.25, view.k * (e.deltaY < 0 ? 1.1 : 0.9)));
    view.x = mx - (mx - view.x) * k2 / view.k;
    view.y = my - (my - view.y) * k2 / view.k;
    view.k = k2; applyView();
  }, { passive: false });
  $("#zoom-reset").addEventListener("click", fitView);
  window.addEventListener("resize", fitView);
}

// ---------- sheets ----------
function openSheet(id) {
  $("#sheet-backdrop").classList.remove("hidden");
  document.querySelectorAll(".sheet").forEach((s) => s.classList.add("hidden"));
  $(id).classList.remove("hidden");
}
function closeSheets() {
  $("#sheet-backdrop").classList.add("hidden");
  document.querySelectorAll(".sheet").forEach((s) => s.classList.add("hidden"));
}
$("#sheet-backdrop").addEventListener("click", closeSheets);
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeSheets));
let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add("hidden"), 3400);
}

// ---------- check-in ----------
const TYPES = [["run", "🏃 跑步"], ["stretch", "🧘 拉筋"], ["baduanjin", "☯️ 八段錦"], ["yoga", "🌿 Yoga"], ["walk", "🚶 行路"], ["other", "💪 其他"]];
const ci = { person: null, type: "stretch", minutes: 10, when: "today" };
function seg(el, options, get, set) {
  el.innerHTML = "";
  for (const [v, label] of options) {
    const b = document.createElement("button");
    b.textContent = label; b.className = get() === v ? "on" : "";
    b.addEventListener("click", () => { set(v); seg(el, options, get, set); ciHint(); });
    el.appendChild(b);
  }
}
function ciHint() {
  const el = $("#ci-hint");
  if (ci.type === "run" && ci.minutes >= 30) el.textContent = "呢次會計入跑步格 🏃";
  else if (ci.minutes >= 10) el.textContent = "呢次會計入自由格（或者超額獎勵）🐾";
  else el.textContent = "少過 10 分鐘唔會計格㗎，郁多陣啦 😼";
}
function openCheckin() {
  ci.person = state.me || "dennis";
  seg($("#ci-person"), L.PEOPLE.map((p) => [p, L.PERSON_LABEL[p]]), () => ci.person, (v) => ci.person = v);
  seg($("#ci-type"), TYPES, () => ci.type, (v) => { ci.type = v; if (v === "run" && ci.minutes < 30) ci.minutes = 30; syncMinutes(); });
  seg($("#ci-when"), [["today", "今日"], ["yesterday", "尋日（補打卡）"]], () => ci.when, (v) => ci.when = v);
  syncMinutes(); ciHint();
  openSheet("#sheet-checkin");
}
function syncMinutes() {
  seg($("#ci-min"), [10, 15, 20, 30, 45].map((m) => [m, m + " 分"]), () => ci.minutes, (v) => { ci.minutes = v; $("#ci-min-custom").value = ""; });
}
$("#ci-min-custom").addEventListener("input", (e) => {
  const v = parseInt(e.target.value, 10);
  if (v > 0) { ci.minutes = v; syncMinutes(); ciHint(); }
});
$("#btn-checkin").addEventListener("click", openCheckin);
$("#ci-submit").addEventListener("click", () => {
  if (ci.minutes < 10) { toast("少過 10 分鐘唔會計格㗎 😼"); return; }
  const date = ci.when === "yesterday" ? L.addDays(today(), -1) : today();
  state.checkins.push({ id: Date.now() + "-" + Math.random().toString(36).slice(2, 7),
    person: ci.person, type: ci.type, minutes: ci.minutes, date, ts: Date.now() });
  save(); closeSheets(); render();
  const ws = L.weekState(state, L.weekKey(today()));
  toast(ws.complete ? "🎉 今個星期 6 格完成晒！世界推進咗一步" :
    ws.per[ci.person].done ? "你今個星期做完晒喇，叻！🏮" : "打卡成功，小金好開心 🐾");
});

// ---------- hearts ----------
const PRESETS = ["💗 叻呀，繼續加油！", "🐾 小金話你得嘅！", "🔥 唔好俾火焰斷呀", "🏃 跑完請你食好嘢", "😼 我做完喇，你呢？"];
$("#btn-heart").addEventListener("click", () => {
  const box = $("#heart-presets"); box.innerHTML = "";
  for (const text of PRESETS) {
    const b = document.createElement("button");
    b.textContent = text;
    b.addEventListener("click", () => {
      state.hearts.push({ id: Date.now() + "-" + Math.random().toString(36).slice(2, 7),
        from: state.me || "dennis", text, ts: Date.now() });
      save(); closeSheets(); toast("送出咗 💗 對方開 app 就會見到");
    });
    box.appendChild(b);
  }
  openSheet("#sheet-heart");
});
function showNewHearts() {
  const seen = +(localStorage.getItem("cat-world-hearts-seen") || 0);
  const fresh = state.hearts.filter((h) => h.ts > seen && h.from !== state.me);
  if (fresh.length) toast(fresh[fresh.length - 1].text);
  localStorage.setItem("cat-world-hearts-seen", String(Date.now()));
}

// ---------- encyclopedia / cat detail ----------
$("#btn-book").addEventListener("click", () => {
  const st = steps();
  const unlocked = WORLD.cats.filter((c) => st >= c.step).length;
  $("#book-count").textContent = `（已入住 ${unlocked} / ${WORLD.cats.length}）`;
  const grid = $("#book-grid"); grid.innerHTML = "";
  for (const cat of WORLD.cats) {
    const un = st >= cat.step;
    const cell = document.createElement("div");
    cell.className = "book-cell" + (un ? "" : " locked");
    cell.innerHTML = `<img src="img/cats/${cat.code}.png" alt="">
      <div class="bn">${un ? cat.name : "？？？"}</div>
      <div class="bs">${un ? cat.shop : "未入住…"}</div>`;
    if (un) cell.addEventListener("click", () => openCat(cat));
    grid.appendChild(cell);
  }
  openSheet("#sheet-book");
});
function openCat(cat) {
  $("#cat-detail").innerHTML = `
    <img class="sheet-img" src="img/sheets/${cat.code}.webp" alt="${cat.name}">
    <h2>${cat.name}</h2>
    <p>🏠 地頭：${cat.shop}</p>
    <p>🐱 性格：${cat.personality}</p>
    <p>📅 入住日期：${state.joinedAt[cat.code] || "一開始就喺度"}</p>`;
  openSheet("#sheet-cat");
}

// ---------- settings ----------
$("#btn-settings").addEventListener("click", () => { renderSettings(); openSheet("#sheet-settings"); });
function renderSettings() {
  seg($("#set-me"), L.PEOPLE.map((p) => [p, L.PERSON_LABEL[p]]), () => state.me, (v) => { state.me = v; save(); render(); renderSettings(); });
  const hourSel = $("#set-hour");
  hourSel.innerHTML = Array.from({ length: 24 }, (_, h) =>
    `<option value="${h}" ${h === state.reminderHour ? "selected" : ""}>${String(h).padStart(2, "0")}:00</option>`).join("");
  hourSel.onchange = () => { state.reminderHour = +hourSel.value; save(); };
  const wk = L.weekKey(today()), ws = L.weekState(state, wk);
  $("#btn-pause").textContent = ws.paused ? "取消暫停今個星期" : "暫停今個星期（病／旅行）";
  $("#btn-pause").onclick = () => {
    state.pauseWeeks = ws.paused ? state.pauseWeeks.filter((w) => w !== wk) : [...state.pauseWeeks, wk];
    save(); render(); renderSettings();
    toast(ws.paused ? "取消暫停，繼續努力 🐾" : "今個星期暫停，唔催你，好好休息 🌿");
  };
  const bank = L.freezeBank(state, today());
  $("#bank-status").textContent = `保底格存貨：${bank} 格（每 3 次超額運動換 1 格；已超額 ${L.totalExtras(state, today())} 次）`;
  const fa = $("#freeze-area"); fa.innerHTML = "";
  if (bank > 0) {
    for (const p of L.PEOPLE) {
      const w = ws.per[p];
      if (w.run < 1) fa.appendChild(freezeBtn(p, "run", `用保底格補 ${L.PERSON_LABEL[p]} 跑步格`));
      if (w.free < 2) fa.appendChild(freezeBtn(p, "free", `用保底格補 ${L.PERSON_LABEL[p]} 自由格`));
    }
  }
  $("#push-status").textContent = !("Notification" in window) ? "呢部機唔支援通知。"
    : Notification.permission === "granted" ? "通知已開啟 ✅（每日推送需要接雲端，見 README）"
    : "未開啟通知。";
}
function freezeBtn(person, slot, label) {
  const b = document.createElement("button");
  b.className = "ghost"; b.textContent = label; b.style.margin = "4px 6px 4px 0";
  b.addEventListener("click", () => {
    state.freezesUsed.push({ week: L.weekKey(today()), person, slot });
    save(); render(); renderSettings(); toast("保底格用咗，火焰保住 🔥");
  });
  return b;
}
$("#btn-push").addEventListener("click", async () => {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) { toast("呢部機唔支援推送"); return; }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { toast("未俾通知權限，小金催唔到你㗎 😿"); return; }
  const vapid = (window.CATWORLD_CONFIG || {}).vapidPublicKey;
  if (!vapid) { toast("通知權限已開 ✅ 每日推送要接雲端先啟動到"); renderSettings(); return; }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: Uint8Array.from(atob(vapid.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
    });
    const ok = await savePushSubscription(sub, state.me || "dennis", state.reminderHour);
    toast(ok ? "每日提醒推送已開啟 🔔" : "訂閱儲存失敗，稍後再試");
  } catch (e) { toast("推送訂閱失敗：" + e.message); }
  renderSettings();
});
$("#btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "cat-world-backup.json"; a.click();
});
$("#import-file").addEventListener("change", async (e) => {
  try {
    const data = JSON.parse(await e.target.files[0].text());
    state = { ...L.emptyState(), ...data }; save(); render(); toast("匯入成功 🐾");
  } catch { toast("匯入失敗，檔案格式唔啱"); }
});

// ---------- boot ----------
buildScene();
initPanZoom();
fitView();
render();
showNewHearts();
if (new URLSearchParams(location.search).get("checkin")) openCheckin();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
initSync(mergeRemote, (msg) => { $("#sync-status").textContent = msg; renderAuth(); });
function renderAuth() {
  const area = $("#auth-area");
  if (!syncConfigured || area.dataset.done) return;
  area.dataset.done = "1";
  area.innerHTML = `<input id="auth-email" type="email" placeholder="電郵" style="width:200px">
    <input id="auth-pass" type="password" placeholder="密碼" style="width:140px">
    <button id="auth-btn" class="ghost">登入同步</button>`;
  $("#auth-btn").addEventListener("click", () =>
    signIn($("#auth-email").value, $("#auth-pass").value, mergeRemote,
      (msg) => { $("#sync-status").textContent = msg; }));
}
setInterval(renderPhase, 60000);
