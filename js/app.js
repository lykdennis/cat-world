import { WORLD } from "./data.js";
import * as L from "./logic.js";
import { initSync, signIn, pushState, savePushSubscription, syncConfigured } from "./sync.js";

const VERSION = "v3.2";
const LS_KEY = "cat-world-state-v1";
const $ = (s) => document.querySelector(s);
const today = () => L.dateKey(new Date());
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Radial world: flower shop + plaza at the centre of a 2400x2400 island.
const CENTRE = { x: 1200, y: 1200 };
const PLAZA = { x: 1200, y: 1380 };

let state = load();
function migrate(raw) {
  const merged = { ...L.emptyState(), ...(raw || {}) };
  if (!raw || !Array.isArray(raw.rewardQueue)) {
    // v2 -> v3 upgrade: never flood old celebrations. Only steps crossed
    // after the upgrade enqueue a reward.
    const baseline = Math.max(merged.lastSeenStep || 0, L.progressSteps(merged, today()));
    merged.rewardQueue = [];
    merged.rewardBaselineStep = baseline;
    merged.lastSeenStep = baseline;
  }
  if (typeof merged.rewardBaselineStep !== "number") merged.rewardBaselineStep = merged.lastSeenStep || 0;
  return merged;
}
function load() {
  try { return migrate(JSON.parse(localStorage.getItem(LS_KEY) || "{}")); }
  catch { return migrate({}); }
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
  // rewardQueue / lastSeenStep stay per-device: a partner-triggered unlock
  // is detected in render() and celebrated once on this phone.
  localStorage.setItem(LS_KEY, JSON.stringify(state));
  render();
  toast("收到對方嘅更新 🐾");
}

// ---------- world layout ----------
const SHOPS = [
  { id: "flower", name: "花店", img: "img/env/flower.webp", x: 1200, y: 1240, w: 560, step: 0, signTop: 20, signLeft: 50, intro: "貓咪世界嘅中心，小金嘅屋企" },
  { id: "fruit", name: "水果店", img: "img/env/fruit.webp", x: 1700, y: 855, w: 360, step: 5, signTop: 16, signLeft: 50, intro: "成日幫手餵貓嘅好鄰居" },
  { id: "tailor", name: "改衣店", img: "img/env/tailor.webp", x: 1880, y: 1310, w: 380, step: 5, signTop: 16, signLeft: 50, intro: "布匹同衣車聲入面嘅貓地頭" },
  { id: "meat", name: "肉檔", img: "img/env/meat.webp", x: 1680, y: 1880, w: 360, step: 13, signTop: 16, signLeft: 50, intro: "凍櫃上面係全世界最涼快嘅床" },
  { id: "piano", name: "琴行", img: "img/env/piano.webp", x: 650, y: 855, w: 360, step: 17, signTop: 16, signLeft: 50, intro: "有冷氣、有琴聲嘅避暑勝地" },
  { id: "herbal", name: "藥材店", img: "img/env/herbal.webp", x: 1020, y: 1990, w: 370, step: 19, signTop: 16, signLeft: 50, intro: "百子櫃同藥材香入面瞓晏覺" },
  { id: "plumbing", name: "廁板 · 水喉店", img: "img/env/plumbing.webp", x: 620, y: 1790, w: 360, step: 21, signTop: 16, signLeft: 50, intro: "喉管迷宮入面嘅小小地頭" },
];
const ENV_META = {
  scratch: { name: "貓抓柱", img: "img/env/scratch.webp", x: 1040, y: 1550, w: 125, intro: "磨爪專用，唔好抓花店啲盆栽" },
  house: { name: "貓屋", img: "img/env/cat-house.webp", x: 985, y: 725, w: 240, intro: "有軟墊嘅小屋，邊個霸到邊個瞓" },
  pond: { name: "小池塘", img: "img/env/pond.webp", x: 1450, y: 1600, w: 420, flat: true, intro: "荷葉同蓮花，貓咪飲水望魚嘅地方" },
  flowers: { name: "花圃", img: "img/env/flower-bed.webp", x: 890, y: 1600, w: 330, flat: true, intro: "廣場邊開滿花，蝴蝶都嚟探" },
  forest: { name: "小樹林", img: "img/env/trees-b.webp", x: 2050, y: 900, w: 250, intro: "世界邊緣長出嚟嘅樹林" },
  tree: { name: "貓跳台", img: "img/env/cat-tree.webp", x: 745, y: 1290, w: 195, intro: "最高嗰層係邊個嘅王座，心照啦" },
  market: { name: "凍櫃", img: "img/env/freezer.webp", x: 1680, y: 2130, w: 330, zOff: -260, intro: "櫃面凍冰冰，瞓上去爽到唔想起身" },
  lookout: { name: "瞭望台", img: "img/env/lookout.webp", x: 420, y: 560, w: 340, intro: "企喺度可以望晒成個貓咪世界" },
  lake: { name: "湖泊", img: "img/env/lake.webp", x: 470, y: 1370, w: 520, flat: true, intro: "世界大到有湖喇，仲有小木橋" },
};
const EXTRA_PROPS = [
  { img: "img/env/bench-lamp.webp", x: 815, y: 1480, w: 205, step: 0 },
  { img: "img/env/bench-lamp.webp", x: 1620, y: 1180, w: 195, step: 5 },
  { img: "img/env/flower-bed.webp", x: 1300, y: 1760, w: 300, step: 7, flat: true },
  { img: "img/env/flower-bed.webp", x: 1200, y: 1625, w: 330, step: 7, flat: true },
  { img: "img/env/trees-c.webp", x: 380, y: 1640, w: 285, step: 9, flip: -1, tilt: 2 },
  { img: "img/env/trees.webp", x: 2050, y: 1560, w: 285, step: 9, flip: -1, tilt: -2 },
  { img: "img/env/trees-b.webp", x: 900, y: 2050, w: 235, step: 9, flip: 1, tilt: 3 },
  { img: "img/env/bench-lamp.webp", x: 820, y: 615, w: 185, step: 17 },
];
// Three Hong Kong street-tree variants (banyan / camphor / planter), varied flip/tilt/scale so the island
// does not look copy-pasted: [x, y, w, variant, flip, tiltDeg]
const TREE_IMGS = ["img/env/trees.webp", "img/env/trees-b.webp", "img/env/trees-c.webp"];
const BG_TREES = [
  [330, 900, 240, 0, 1, -2], [760, 420, 225, 1, -1, 2], [1200, 330, 262, 2, 1, 0],
  [1620, 430, 232, 0, -1, 3], [2060, 760, 248, 1, 1, -3], [2140, 1280, 270, 2, -1, 2],
  [360, 1720, 225, 1, 1, 2], [760, 2140, 255, 0, 1, -2], [2020, 1900, 240, 2, 1, -1],
  [1500, 2240, 218, 1, -1, -2],
];

function islandPath() {
  const pts = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const r = 1090 + Math.sin(i * 2.7) * 55 + Math.cos(i * 1.3) * 35;
    pts.push([CENTRE.x + Math.cos(a) * r, CENTRE.y + Math.sin(a) * r]);
  }
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], n = pts[(i + 1) % pts.length];
    const mx = (p[0] + n[0]) / 2, my = (p[1] + n[1]) / 2;
    d += ` Q${p[0]} ${p[1]} ${mx} ${my}`;
  }
  return d + " Z";
}
function pathTo(x, y, step) {
  const mx = (PLAZA.x + x) / 2 + (y - PLAZA.y) * 0.08;
  const my = (PLAZA.y + y) / 2 - (x - PLAZA.x) * 0.08;
  return `<g class="map-path" data-step="${step}">
    <path d="M${PLAZA.x} ${PLAZA.y} Q${mx} ${my} ${x} ${y}" fill="none" stroke="#d9cbae" stroke-width="58" stroke-linecap="round"/>
    <path d="M${PLAZA.x} ${PLAZA.y} Q${mx} ${my} ${x} ${y}" fill="none" stroke="#b3a284" stroke-width="7" stroke-linecap="round" stroke-dasharray="2 40"/>
  </g>`;
}
function buildScene() {
  let seed = 42;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const tuftD = Array.from({ length: 260 }, () => {
    const a = rnd() * Math.PI * 2, r = 180 + rnd() * 880;
    const x = CENTRE.x + Math.cos(a) * r, y = CENTRE.y + Math.sin(a) * r;
    return `M${x.toFixed(1)} ${y.toFixed(1)} q4 -20 10 -27 M${(x + 10).toFixed(1)} ${y.toFixed(1)} q0 -22 -6 -31`;
  }).join(" ");
  const tufts = `<path d="${tuftD}" stroke="#6f9a52" stroke-width="4" fill="none" stroke-linecap="round" opacity=".75"/>`;
  const patches = Array.from({ length: 46 }, () => {
    const a = rnd() * Math.PI * 2, r = 150 + rnd() * 900;
    const x = CENTRE.x + Math.cos(a) * r, y = CENTRE.y + Math.sin(a) * r;
    return `<ellipse cx="${x}" cy="${y}" rx="${70 + rnd() * 130}" ry="${26 + rnd() * 42}" fill="${rnd() > .5 ? "#a9c98b" : "#bfd8a4"}" opacity=".55"/>`;
  }).join("");
  const envSteps = Object.fromEntries(WORLD.env.map((e) => [e.kind, e.step]));
  const paths = [
    ...SHOPS.filter((s) => s.step > 0).map((s) => pathTo(s.x, s.y + 30, s.step)),
    ...Object.entries(ENV_META).map(([kind, m]) => pathTo(m.x, m.y, envSteps[kind] ?? 0)),
  ].join("");
  $("#scene").innerHTML = `
    <defs><radialGradient id="ground" cx="50%" cy="46%" r="62%">
      <stop offset="0" stop-color="#b7d194"/><stop offset=".72" stop-color="#97ba74"/>
      <stop offset="1" stop-color="#7ea45f"/></radialGradient></defs>
    <path d="${islandPath()}" fill="#cbbc9e" transform="translate(0 26)"/>
    <path d="${islandPath()}" fill="url(#ground)"/>
    ${patches}
    ${paths}
    <ellipse cx="${PLAZA.x}" cy="${PLAZA.y}" rx="445" ry="198" fill="#e4d8be"/>
    <ellipse cx="${PLAZA.x}" cy="${PLAZA.y}" rx="445" ry="198" fill="none" stroke="#c3b28f" stroke-width="10"/>
    <ellipse cx="${PLAZA.x}" cy="${PLAZA.y}" rx="150" ry="64" fill="#dccdaa"/>
    ${tufts}
    <g id="deco"></g>`;

  const actors = $("#actors");
  actors.innerHTML = "";
  const addProp = (p) => {
    const el = document.createElement("div");
    el.className = "prop" + (p.flat ? " flat" : "");
    el.dataset.step = p.step;
    if (p.id) el.dataset.propId = p.id;
    el.style.left = p.x + "px";
    el.style.top = p.y + "px";
    el.style.width = p.w + "px";
    el.style.zIndex = Math.round(p.y + (p.zOff || 0));
    el.dataset.img = p.img;
    if (p.flip || p.tilt) el.dataset.tf = `rotate(${p.tilt || 0}deg) scaleX(${p.flip || 1})`;
    el.innerHTML = `<div class="prop-shadow"></div><img alt="" decoding="async" draggable="false">` +
      (p.name ? `<span class="sign" style="top:${p.signTop}%;left:${p.signLeft || 50}%;font-size:${Math.round(p.w * 0.056)}px">${p.name}</span>` : "");
    actors.appendChild(el);
    return el;
  };
  for (const [x, y, w, v, flip, tilt] of BG_TREES) addProp({ img: TREE_IMGS[v], x, y, w, step: 0, flip, tilt });
  for (const p of EXTRA_PROPS) addProp(p);
  for (const s of SHOPS) addProp(s);
  for (const [kind, m] of Object.entries(ENV_META))
    addProp({ ...m, id: `env-${kind}`, step: envSteps[kind] ?? 0, name: null });
  const catsBox = document.createElement("div");
  catsBox.id = "cats";
  catsBox.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none";
  actors.appendChild(catsBox);
}

// ---------- rendering ----------
const milestoneSteps = [...new Set([
  ...WORLD.cats.map((c) => c.step),
  ...WORLD.env.map((e) => e.step),
  ...SHOPS.map((s) => s.step),
])].filter((s) => s > 0).sort((a, b) => a - b);
const maxStep = Math.max(...milestoneSteps);
function steps() { return L.progressSteps(state, today()); }
function rareVisible(cat) {
  if (!cat.rare) return true;
  const d = new Date(); const seed = d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate();
  const h = [...cat.code].reduce((s, ch) => s + ch.charCodeAt(0), seed);
  return h % 3 !== 0;
}

function rewardItemsForStep(step) {
  const items = [];
  for (const c of WORLD.cats.filter((c) => c.step === step))
    items.push({ type: "cat", id: c.code, name: c.name, sub: `🏠 ${c.shop} · ${c.personality}`,
      img: `img/sprites/${c.code}-idle.png`, x: c.x, y: c.y });
  for (const s of SHOPS.filter((s) => s.step === step))
    items.push({ type: "shop", id: s.id, name: s.name, sub: s.intro, img: s.img, x: s.x, y: s.y - 120 });
  for (const e of WORLD.env.filter((e) => e.step === step)) {
    const m = ENV_META[e.kind];
    if (m) items.push({ type: "env", id: e.kind, name: m.name, sub: m.intro, img: m.img, x: m.x, y: m.y - 60 });
  }
  return items;
}
function detectRewards(st) {
  if (st <= state.lastSeenStep) return;
  const crossed = L.crossedMilestones(state.lastSeenStep, st, milestoneSteps);
  const rewards = crossed
    .map((step) => L.makeReward(step, rewardItemsForStep(step)))
    .filter((r) => r.items.length);
  for (const c of WORLD.cats)
    if (c.step > state.lastSeenStep && c.step <= st && !state.joinedAt[c.code])
      state.joinedAt[c.code] = today();
  state.rewardQueue = L.enqueueRewards(state.rewardQueue, rewards);
  state.lastSeenStep = st;
  save();
  if (rewards.length) setTimeout(maybeShowCelebration, 450);
}

function render() {
  const st = steps(), wk = L.weekKey(today()), ws = L.weekState(state, wk);
  $("#version").textContent = VERSION + (syncConfigured ? "" : " · 本機模式");
  $("#flame-n").textContent = L.flameWeeks(state, today());
  const next = L.nextMilestone(st, milestoneSteps);
  $("#lamps").innerHTML = L.PEOPLE.map((p) =>
    `<span class="lamp ${ws.per[p].done ? "lit" : ""}">${ws.per[p].done ? "🏮" : "🕯️"} ${L.PERSON_LABEL[p]}</span>`).join("");
  detectRewards(st);
  document.querySelectorAll(".prop").forEach((el) => {
    const unlocked = st >= +el.dataset.step;
    el.style.display = unlocked ? "" : "none";
    if (unlocked) {
      const img = el.querySelector("img");
      if (img && !img.getAttribute("src")) {
        img.src = el.dataset.img;
        if (el.dataset.tf) { img.style.transform = el.dataset.tf; img.style.transformOrigin = "50% 100%"; }
      }
    }
  });
  document.querySelectorAll(".map-path").forEach((g) => {
    g.style.display = st >= +g.dataset.step ? "" : "none";
  });
  const deco = Math.min(L.decorations(state, today()), 48);
  $("#deco").innerHTML = Array.from({ length: deco }, (_, i) => {
    const a = i * 2.39996, r = 300 + (i % 9) * 62;
    const x = PLAZA.x + Math.cos(a) * r, y = PLAZA.y + Math.sin(a) * r * 0.72;
    return `<g><circle cx="${x}" cy="${y}" r="11" fill="${["#c96f4a", "#e8dcc0", "#d9a441"][i % 3]}"/><circle cx="${x}" cy="${y}" r="4.5" fill="#8a5a3b"/></g>`;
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
// Strict rule: ONLY the walk pose translates. Play/sit/sleep/idle are
// stationary; chasing stops in range, plays, then walks again if needed.
const TRAITS = {
  c07: { sleep: .18, play: .25, radius: 230, speed: 52 },
  c03: { sleep: .15, play: .3, radius: 380, speed: 66 },
  c11: { sleep: .62, play: .04, radius: 150, speed: 30 },
  c05: { sleep: .2, play: .05, radius: 430, speed: 50 },
  c09: { sleep: .3, play: .12, radius: 190, speed: 38 },
  c02: { sleep: .12, play: .5, radius: 360, speed: 88 },
  c12: { sleep: .1, play: .55, radius: 400, speed: 98 },
  c04: { sleep: .12, play: .35, radius: 560, speed: 76 },
  c10: { sleep: .58, play: .03, radius: 110, speed: 28 },
  c06: { sleep: .25, play: .05, radius: 170, speed: 42 },
  c13: { sleep: .3, play: .18, radius: 240, speed: 54 },
  c08: { sleep: .28, play: .3, radius: 260, speed: 58 },
  c01: { sleep: .3, play: .12, radius: 190, speed: 46 },
};
const PAIRS = [
  ["c07", "c03", "follow"], ["c02", "c12", "chase"], ["c12", "c03", "chase"],
  ["c09", "c02", "cuddle"], ["c06", "c10", "stick"], ["c09", "c04", "cuddle"],
  ["c12", "c07", "chase"], ["c11", "c05", "cuddle"],
];
// Walk sprites face left, except one that faces right. Play/front poses are
// never mirrored (asymmetric markings must stay on the correct side).
const WALK_FACING = { c03: 1 };
let agents = new Map();
let agentSig = "";
let nextPairAt = performance.now() + 6000;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function clampToIsland(x, y, maxR = 1030) {
  const dx = x - CENTRE.x, dy = y - CENTRE.y;
  const d = Math.hypot(dx, dy);
  if (d <= maxR) return { x, y };
  return { x: CENTRE.x + dx / d * maxR, y: CENTRE.y + dy / d * maxR };
}

function setPose(a, pose) {
  if (a.pose === pose) return;
  a.pose = pose;
  const next = a.imgB, cur = a.imgA;
  const token = (a.poseToken = (a.poseToken || 0) + 1);
  const swap = () => {
    if (a.poseToken !== token) return;
    next.style.opacity = "1";
    cur.style.opacity = "0";
    a.imgA = next; a.imgB = cur;
  };
  next.onload = swap;
  next.src = `img/sprites/${a.cat.code}-${pose}.png`;
  if (next.complete && next.naturalWidth) swap();
  a.zzz.style.display = pose === "sleep" ? "" : "none";
}
function place(a) {
  const z = Math.round(a.y);
  if (a._px === a.x && a._py === a.y && a._pz === z) return;
  a._px = a.x; a._py = a.y; a._pz = z;
  a.el.style.transform = `translate3d(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px,0) translate(-50%,-100%)`;
  a.el.style.zIndex = z;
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
    el.dataset.code = cat.code;
    el.style.width = cat.size * 1.18 + "px";
    el.innerHTML = `<div class="shadow"></div>
      <div class="sprite-wrap"><img class="layer-a" alt=""><img class="layer-b" alt="" style="opacity:0"></div>
      <span class="zzz" style="display:none">💤</span><span class="tag">${cat.name}</span>`;
    box.appendChild(el);
    const prev = old.get(cat.code);
    const a = prev || {
      cat, x: cat.x + rnd(-40, 40), y: cat.y + rnd(-16, 16),
      tx: cat.x, ty: cat.y, state: "idle", until: 0, pose: "", flip: 1, pair: null, phase: rnd(0, 9),
    };
    a.cat = cat; a.el = el;
    a.imgA = el.querySelector(".layer-a"); a.imgB = el.querySelector(".layer-b");
    a.shadow = el.querySelector(".shadow");
    a.zzz = el.querySelector(".zzz");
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
const butterfly = { x: PLAZA.x, y: PLAZA.y - 160, tx: PLAZA.x + 200, ty: PLAZA.y - 220, until: 0 };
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

// Tap flow: 1st tap = reaction + name bubble; 2nd tap while bubble shows =
// encyclopedia. Dragging the map never triggers a tap.
let lastDragEnd = 0;
let selectedCode = null;
let bubbleExpiresAt = 0;
let nameTimer = null;
function clearName() {
  selectedCode = null; bubbleExpiresAt = 0;
  clearTimeout(nameTimer);
  document.querySelectorAll(".cat.show-name").forEach((el) => el.classList.remove("show-name"));
}
function tapCat(a) {
  if (Date.now() - lastDragEnd < 260) return;
  const now = Date.now();
  if (L.nextTapAction(selectedCode, a.cat.code, now, bubbleExpiresAt) === "open") {
    clearName();
    openCat(a.cat);
    return;
  }
  clearName();
  selectedCode = a.cat.code;
  bubbleExpiresAt = now + 2900;
  a.el.classList.add("show-name");
  nameTimer = setTimeout(clearName, 2900);
  a.state = "react"; a.until = performance.now() + 1250; a.pair = null;
  setPose(a, "play");
  a.el.classList.remove("react"); void a.el.offsetWidth; a.el.classList.add("react");
  hearts(a.x, a.y, a.cat.code === "c02" ? 5 : 3);
  setTimeout(() => { if (a.state === "react") { a.state = "idle"; a.until = 0; } }, 1250);
}

function homeTarget(a) {
  const t = TRAITS[a.cat.code] || { radius: 220 };
  const ang = rnd(0, Math.PI * 2), r = rnd(40, t.radius);
  return clampToIsland(a.cat.x + Math.cos(ang) * r, a.cat.y + Math.sin(ang) * r * 0.72);
}
function choose(a, now) {
  const t = TRAITS[a.cat.code] || { sleep: .2, play: .2, radius: 220, speed: 54 };
  const night = new Date().getHours() >= 22 || new Date().getHours() < 6;
  const r = Math.random();
  a.pair = null;
  if (r < t.sleep + (night ? 0.3 : 0)) {
    a.state = "sleep"; setPose(a, "sleep"); a.until = now + rnd(9000, 22000);
  } else if (r < t.sleep + t.play && Math.random() < 0.55) {
    a.state = "chase-bug"; a.until = now + rnd(4500, 8000);
  } else if (r < 0.78) {
    const tgt = homeTarget(a); a.tx = tgt.x; a.ty = tgt.y;
    a.state = "walk"; setPose(a, "walk"); a.until = now + 16000;
  } else {
    a.state = "idle";
    setPose(a, Math.random() < 0.22 ? "play" : (Math.random() < 0.6 ? "sit" : "idle"));
    a.until = now + rnd(3500, 8000);
  }
}
// Only ever called while the walk pose is showing.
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
  if (mode === "chase") pair.phase = "chase";
}
function tickPair(a, now, dt) {
  const p = a.pair; if (!p) return;
  const other = p.a === a ? p.b : p.a;
  const t = TRAITS[a.cat.code] || { speed: 56 };
  if (now > p.until) { a.pair = null; a.until = 0; return; }
  if (p.mode === "chase") {
    if (a === p.a) { // chaser: walk until in range, then stationary play
      const dist = Math.hypot(other.x - a.x, other.y - a.y);
      const decision = L.chaseDecision(dist, a.pose);
      setPose(a, decision);
      if (decision === "walk") moveToward(a, other.x, other.y, t.speed * 1.65, dt);
    } else { // fleer darts to new spots, always walking while moving
      if (!a.flee || Math.hypot(a.flee.x - a.x, a.flee.y - a.y) < 30)
        a.flee = homeTarget(a);
      setPose(a, "walk");
      moveToward(a, a.flee.x, a.flee.y, t.speed * 1.5, dt);
    }
    return;
  }
  // follow / cuddle / stick: gather, then sit together (stationary)
  const anchor = p.mode === "stick" ? p.b : p.a;
  if (a === anchor && p.mode !== "follow") {
    if (p.phase === "meet") setPose(a, "sit");
    return;
  }
  if (p.mode === "follow" && a === p.b && p.phase === "lead") {
    setPose(a, "walk");
    if (moveToward(a, a.tx, a.ty, t.speed, dt)) p.phase = "meet";
    return;
  }
  const tx = other.x + (a.x < other.x ? -72 : 72), ty = other.y + 4;
  if (Math.hypot(tx - a.x, ty - a.y) < 30) {
    if (a.pose === "walk") setPose(a, Math.random() < 0.18 ? "play" : "sit");
    if (Math.random() < dt * 0.14) hearts((a.x + other.x) / 2, Math.min(a.y, other.y), 1);
    if (p.mode === "follow" && a === p.b && Math.random() < dt * 0.05) {
      const tgt = homeTarget(a); a.tx = tgt.x; a.ty = tgt.y; p.phase = "lead";
    }
  } else {
    setPose(a, "walk");
    moveToward(a, tx, ty, t.speed * 1.25, dt);
  }
}
let lastTick = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastTick) / 1000); lastTick = now;
  if (document.hidden || reducedMotion || !agents.size) return;
  const radius = L.unlockedRadius(steps(), maxStep);
  if (now > butterfly.until) {
    const ang = rnd(0, Math.PI * 2), r = rnd(80, Math.max(160, radius - 90));
    butterfly.tx = CENTRE.x + Math.cos(ang) * r;
    butterfly.ty = CENTRE.y + Math.sin(ang) * r * 0.8;
    butterfly.until = now + rnd(2600, 5200);
  }
  const bd = Math.hypot(butterfly.tx - butterfly.x, butterfly.ty - butterfly.y) || 1;
  butterfly.x += (butterfly.tx - butterfly.x) / bd * 70 * dt;
  butterfly.y += (butterfly.ty - butterfly.y) / bd * 70 * dt + Math.sin(now / 240) * 26 * dt;
  const bel = $("#butterfly");
  if (bel) bel.style.transform = `translate3d(${butterfly.x.toFixed(1)}px,${butterfly.y.toFixed(1)}px,0) translate(-50%,-100%)`;

  if (now > nextPairAt) { startPair(now); nextPairAt = now + rnd(7000, 14000); }
  const king = agents.get("c05");
  for (const a of agents.values()) {
    const t = TRAITS[a.cat.code] || { speed: 54 };
    if (a.state === "react") { /* stationary reaction */ }
    else if (a.pair) tickPair(a, now, dt);
    else if (king && a !== king && a.state !== "sleep"
      && Math.hypot(king.x - a.x, king.y - a.y) < 240 && king.pose === "walk") {
      const away = Math.atan2(a.y - king.y, a.x - king.x);
      const tgt = clampToIsland(a.x + Math.cos(away) * 200, a.y + Math.sin(away) * 130);
      setPose(a, "walk");
      moveToward(a, tgt.x, tgt.y, t.speed * 1.35, dt);
    }
    else if (now > a.until) choose(a, now);
    else if (a.state === "walk") {
      setPose(a, "walk");
      if (moveToward(a, a.tx, a.ty, t.speed, dt)) a.until = 0;
    } else if (a.state === "chase-bug") {
      const dist = Math.hypot(butterfly.x - a.x, butterfly.y + 46 - a.y);
      const decision = L.chaseDecision(dist, a.pose);
      setPose(a, decision);
      if (decision === "walk") moveToward(a, butterfly.x, butterfly.y + 46, t.speed * 1.55, dt);
    }
    // Motion styling: bob/tilt only while walking; shadow stays on the
    // ground and only shrinks during the tap hop (CSS .react).
    const walking = L.canTranslate(a.pose) && a.state !== "react";
    const bob = walking ? Math.abs(Math.sin(now / 128 + a.phase)) * -7 : 0;
    const tilt = walking ? Math.sin(now / 128 + a.phase) * 2.4 : 0;
    const facing = WALK_FACING[a.cat.code] || -1;
    const sx = a.pose === "walk" ? a.flip * facing : 1;
    const tf = `translateY(${bob.toFixed(2)}px) rotate(${tilt.toFixed(2)}deg) scaleX(${sx})`;
    if (a._tf !== tf) {
      a._tf = tf;
      for (const img of [a.imgA, a.imgB]) img.style.transform = tf;
    }
    place(a);
  }
}
requestAnimationFrame(tick);

// ---------- camera: pan / pinch zoom, framed on the unlocked world ----------
const view = { x: 0, y: 0, k: 0.4 };
let viewAnim = null;
function viewportSize() {
  const r = $("#viewport").getBoundingClientRect();
  return { w: r.width || 390, h: r.height || 560 };
}
function fullK() {
  const { w, h } = viewportSize();
  return Math.min(w, h) / 2420;
}
function applyView() {
  $("#world").style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`;
}
function clampView() {
  view.k = clamp(view.k, fullK() * 0.82, 1.12);
  const { w, h } = viewportSize();
  let cx = (w / 2 - view.x) / view.k;
  let cy = (h / 2 - view.y) / view.k;
  const c = clampToIsland(cx, cy, 1210);
  cx = c.x; cy = c.y;
  view.x = w / 2 - cx * view.k;
  view.y = h / 2 - cy * view.k;
}
function setCentre(cx, cy, k) {
  const { w, h } = viewportSize();
  view.k = k;
  view.x = w / 2 - cx * k;
  view.y = h / 2 - cy * k;
  clampView();
  applyView();
}
function animateView(cx, cy, k, ms = 900) {
  if (reducedMotion || ms <= 0) { setCentre(cx, cy, k); return; }
  const { w, h } = viewportSize();
  const from = { cx: (w / 2 - view.x) / view.k, cy: (h / 2 - view.y) / view.k, k: view.k };
  const start = performance.now();
  cancelAnimationFrame(viewAnim);
  const frame = (now) => {
    const t = Math.min(1, (now - start) / ms);
    const e = 1 - Math.pow(1 - t, 3);
    setCentre(from.cx + (cx - from.cx) * e, from.cy + (cy - from.cy) * e,
      from.k + (k - from.k) * e);
    if (t < 1) viewAnim = requestAnimationFrame(frame);
  };
  viewAnim = requestAnimationFrame(frame);
}
function fitRadius(radius, animate = true, centre = CENTRE) {
  const { w, h } = viewportSize();
  const k = Math.min(w, h) / (radius * 2) * 1.06;
  if (animate) animateView(centre.x, centre.y, k);
  else setCentre(centre.x, centre.y, k);
}
function fitUnlocked(animate = true) {
  fitRadius(L.unlockedRadius(steps(), maxStep), animate);
}
function flyTo(x, y) {
  const { w, h } = viewportSize();
  const k = clamp(Math.min(w, h) / 900, fullK(), 0.62);
  animateView(x, y, k, 950);
  const ring = document.createElement("div");
  ring.className = "highlight-ring";
  const size = 340;
  ring.style.width = size + "px"; ring.style.height = size + "px";
  ring.style.left = x + "px"; ring.style.top = y + "px";
  $("#fx").appendChild(ring);
  setTimeout(() => ring.remove(), 3200);
}
function initPanZoom() {
  const vp = $("#viewport"); const pointers = new Map();
  let lastDist = 0, moved = false, downAt = 0;
  vp.addEventListener("pointerdown", (e) => {
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) { moved = false; downAt = Date.now(); }
    cancelAnimationFrame(viewAnim);
  });
  vp.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    const [px, py] = pointers.get(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) {
      const dx = e.clientX - px, dy = e.clientY - py;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      if (moved) { view.x += dx; view.y += dy; clampView(); applyView(); }
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
      if (lastDist) {
        const cx = (pts[0][0] + pts[1][0]) / 2, cy = (pts[0][1] + pts[1][1]) / 2;
        const rect = vp.getBoundingClientRect();
        const mx = cx - rect.left, my = cy - rect.top;
        const k2 = clamp(view.k * dist / lastDist, fullK() * 0.82, 1.12);
        view.x = mx - (mx - view.x) * k2 / view.k;
        view.y = my - (my - view.y) * k2 / view.k;
        view.k = k2; moved = true; clampView(); applyView();
      }
      lastDist = dist;
    }
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastDist = 0;
    if (moved) lastDragEnd = Date.now();
  };
  vp.addEventListener("pointerup", end);
  vp.addEventListener("pointercancel", end);
  vp.addEventListener("click", (e) => {
    if (Date.now() - lastDragEnd < 260) return;
    if (!e.target.closest(".cat")) clearName();
  });
  vp.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = vp.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const k2 = clamp(view.k * (e.deltaY < 0 ? 1.1 : 0.9), fullK() * 0.82, 1.12);
    view.x = mx - (mx - view.x) * k2 / view.k;
    view.y = my - (my - view.y) * k2 / view.k;
    view.k = k2; clampView(); applyView();
  }, { passive: false });
  $("#btn-centre").addEventListener("click", () => fitUnlocked(true));
  $("#btn-full").addEventListener("click", () => fitRadius(1210, true));
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { clampView(); applyView(); }, 120);
  });
}

// ---------- weekly-mission reward celebration ----------
let currentReward = null;
let celebrationShowing = false;
function sheetOpen() {
  return !$("#sheet-backdrop").classList.contains("hidden");
}
function maybeShowCelebration() {
  if (celebrationShowing || sheetOpen()) return;
  const pending = L.pendingRewards(state.rewardQueue);
  if (!pending.length) return;
  showCelebration(pending[0]);
}
function showCelebration(reward) {
  currentReward = reward;
  celebrationShowing = true;
  clearName();
  const st = steps();
  const unlockedCats = WORLD.cats.filter((c) => st >= c.step);
  const hero = reward.items.find((i) => i.type === "cat");
  const rowCats = unlockedCats.slice(-9);
  $("#cel-cats").innerHTML = rowCats.map((c, i) =>
    `<img src="img/sprites/${c.code}-play.png" alt="" class="${hero && c.code === hero.id ? "hero" : ""}"
      style="animation-delay:${(i % 5) * 0.11}s">`).join("");
  $("#cel-items").innerHTML = reward.items.map((i) => `
    <div class="cel-item">
      <div class="cel-img-wrap"><img src="${i.img}" alt=""></div>
      <div class="cel-name">${i.name}</div>
      <div class="cel-sub">${i.sub}</div>
    </div>`).join("");
  const card = $("#cel-card");
  card.classList.remove("revealed");
  $("#cel-flame").textContent = "🔥 今個星期 6 格完成晒！";
  $("#cel-text").textContent = "貓咪世界有新嘢出現咗…㩒下張卡睇下係咩 👀";
  const remaining = L.pendingRewards(state.rewardQueue).length;
  $("#cel-close").textContent = remaining > 1 ? "下一個獎勵" : "遲啲先";
  const confetti = $("#cel-confetti");
  confetti.innerHTML = reducedMotion ? "" : Array.from({ length: 42 }, () => {
    const left = Math.random() * 100, delay = Math.random() * 1.6;
    const dur = 2.6 + Math.random() * 2.2, size = 16 + Math.random() * 18;
    const ch = ["🌸", "🐾", "✨", "💛"][Math.floor(Math.random() * 4)];
    return `<span style="left:${left}%;animation-delay:${delay}s;animation-duration:${dur}s;font-size:${size}px">${ch}</span>`;
  }).join("");
  $("#celebration").classList.remove("hidden");
  setTimeout(revealCelebration, reducedMotion ? 60 : 820);
}
function revealCelebration() {
  if (!currentReward) return;
  $("#cel-card").classList.add("revealed");
  const names = currentReward.items.map((i) => i.name).join("、");
  $("#cel-text").textContent = `解鎖咗：${names} 🎉 世界又大咗少少喇！`;
}
function finishCelebration(goToMap) {
  if (!currentReward) return;
  const reward = currentReward;
  state.rewardQueue = L.markRewardSeen(state.rewardQueue, reward.id);
  save();
  currentReward = null;
  celebrationShowing = false;
  $("#celebration").classList.add("hidden");
  $("#cel-confetti").innerHTML = "";
  const more = L.pendingRewards(state.rewardQueue).length > 0;
  if (goToMap && reward.items.length) {
    const target = reward.items[0];
    flyTo(target.x, target.y);
    if (more) setTimeout(maybeShowCelebration, 1900);
  } else if (more) {
    setTimeout(maybeShowCelebration, 380);
  } else {
    fitUnlocked(true);
  }
}
$("#cel-card").addEventListener("click", (e) => {
  if (!e.target.closest("button")) revealCelebration();
});
$("#cel-go").addEventListener("click", () => finishCelebration(true));
$("#cel-close").addEventListener("click", () => finishCelebration(false));

// ---------- sheets ----------
function openSheet(id) {
  clearName();
  $("#sheet-backdrop").classList.remove("hidden");
  document.querySelectorAll(".sheet").forEach((s) => s.classList.add("hidden"));
  $(id).classList.remove("hidden");
}
function closeSheets() {
  $("#sheet-backdrop").classList.add("hidden");
  document.querySelectorAll(".sheet").forEach((s) => s.classList.add("hidden"));
  setTimeout(maybeShowCelebration, 320);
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
  if (L.pendingRewards(state.rewardQueue).length) {
    // Weekly unlock: full celebration screen takes over (render queued it).
    setTimeout(maybeShowCelebration, 380);
  } else {
    hearts(PLAZA.x, PLAZA.y, 4);
    toast(ws.complete ? "🎉 今個星期 6 格完成晒！" :
      ws.per[ci.person].done ? "你今個星期做完晒喇，叻！🏮" : "打卡成功，小金好開心 🐾");
  }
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
    state = migrate(data); save(); render(); fitUnlocked(true); toast("匯入成功 🐾");
  } catch { toast("匯入失敗，檔案格式唔啱"); }
});

// ---------- boot ----------
buildScene();
initPanZoom();
render();
fitUnlocked(false);
showNewHearts();
setTimeout(maybeShowCelebration, 700);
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
