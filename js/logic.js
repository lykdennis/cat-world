// Pure game logic: weekly slots, progress, streaks, extras, reminders.
// No DOM here so it can be unit-tested with node.

export const PEOPLE = ["dennis", "wife"];
export const PERSON_LABEL = { dennis: "Dennis", wife: "Florence" };

export function dateKey(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Monday-based week key (local time).
export function weekKey(dateStr) {
  const d = new Date(dateStr + "T12:00:00");
  const day = (d.getDay() + 6) % 7; // Mon=0
  d.setDate(d.getDate() - day);
  return dateKey(d);
}

export function addDays(dateStr, n) {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

// Fill one person's slots for a week from their check-ins (chronological).
// Slots: 2 free (>=10 min any type) + 1 run (>=30 min run).
// Sessions beyond the 3 slots are extras. Sub-threshold sessions count for nothing.
export function personWeek(checkins, person, wk, freezesUsed = []) {
  const mine = checkins
    .filter((c) => c.person === person && weekKey(c.date) === wk)
    .sort((a, b) => a.ts - b.ts);
  let free = 0, run = 0, extras = 0;
  const filledBy = [];
  for (const c of mine) {
    if (c.type === "run" && c.minutes >= 30 && run === 0) { run = 1; filledBy.push(c.id); }
    else if (c.minutes >= 10 && free < 2) { free += 1; filledBy.push(c.id); }
    else if (c.minutes >= 10) { extras += 1; }
  }
  // Banked freeze slots applied to this person/week cover missing slots.
  let frozen = 0;
  for (const f of freezesUsed) {
    if (f.person === person && f.week === wk) {
      if (f.slot === "run" && run === 0) { run = 1; frozen += 1; }
      else if (f.slot === "free" && free < 2) { free += 1; frozen += 1; }
    }
  }
  return { free, run, extras, frozen, done: free >= 2 && run >= 1, total: free + run };
}

export function weekState(state, wk) {
  const per = {};
  for (const p of PEOPLE) per[p] = personWeek(state.checkins, p, wk, state.freezesUsed);
  return {
    per,
    paused: state.pauseWeeks.includes(wk),
    complete: PEOPLE.every((p) => per[p].done),
    slotsDone: PEOPLE.reduce((s, p) => s + per[p].total, 0),
    extras: PEOPLE.reduce((s, p) => s + per[p].extras, 0),
  };
}

// All week keys from the first activity week up to (and including) current week.
export function weekRange(state, todayStr) {
  const cur = weekKey(todayStr);
  const dates = state.checkins.map((c) => c.date).concat(state.pauseWeeks);
  if (!dates.length) return [cur];
  let start = weekKey(dates.sort()[0]);
  if (start > cur) start = cur;
  const out = [];
  for (let w = start; w <= cur; w = addDays(w, 7)) out.push(w);
  return out;
}

// Cumulative completed weeks = world progress steps. World only grows.
export function progressSteps(state, todayStr) {
  return weekRange(state, todayStr).filter((w) => weekState(state, w).complete).length;
}

// Consecutive completed weeks ending with the most recent finished week
// (current week counts if already complete; paused weeks don't break it).
export function flameWeeks(state, todayStr) {
  const weeks = weekRange(state, todayStr);
  let streak = 0;
  for (let i = weeks.length - 1; i >= 0; i--) {
    const ws = weekState(state, weeks[i]);
    if (ws.paused) continue;
    if (ws.complete) { streak += 1; continue; }
    if (i === weeks.length - 1) continue; // current week still in progress
    break;
  }
  return streak;
}

export function totalExtras(state, todayStr) {
  return weekRange(state, todayStr).reduce((s, w) => s + weekState(state, w).extras, 0);
}

// Every 3 extras bank 1 freeze slot; minus those already used.
export function freezeBank(state, todayStr) {
  return Math.max(0, Math.floor(totalExtras(state, todayStr) / 3) - state.freezesUsed.length);
}

export function decorations(state, todayStr) {
  return totalExtras(state, todayStr);
}

// Secondary decoration track: every 3 extras unlock one decoration level.
export function decorationTrack(state, todayStr) {
  const extras = totalExtras(state, todayStr);
  return { extras, level: Math.floor(extras / 3), into: extras % 3, need: 3 - (extras % 3) };
}

// Per-person exercise history, newest first, each entry classified
// run slot / free slot / extra / sub-threshold, plus completed weeks.
export function historyFor(state, person, todayStr) {
  const mine = state.checkins.filter((c) => c.person === person)
    .sort((a, b) => a.ts - b.ts);
  const byWeek = new Map();
  for (const c of mine) {
    const wk = weekKey(c.date);
    if (!byWeek.has(wk)) byWeek.set(wk, []);
    byWeek.get(wk).push(c);
  }
  const entries = [];
  for (const [wk, list] of byWeek) {
    let free = 0, run = 0;
    for (const c of list) {
      let kind = "sub";
      if (c.type === "run" && c.minutes >= 30 && run === 0) { run = 1; kind = "run"; }
      else if (c.minutes >= 10 && free < 2) { free += 1; kind = "free"; }
      else if (c.minutes >= 10) kind = "extra";
      entries.push({ ...c, week: wk, kind });
    }
  }
  entries.sort((a, b) => b.ts - a.ts);
  const completedWeeks = weekRange(state, todayStr)
    .filter((w) => weekState(state, w).complete);
  const totalMinutes = mine.reduce((s, c) => s + c.minutes, 0);
  return { entries, completedWeeks, totalMinutes, sessions: mine.length };
}

// Next world milestone after current steps (from env+cat step list).
export function nextMilestone(steps, milestoneSteps) {
  const future = milestoneSteps.filter((s) => s > steps).sort((a, b) => a - b);
  return future.length ? future[0] : null;
}

// Daily reminder wording (小金 voice), varies with progress.
// Returns null when this person needs no nudge today.
export function reminderText(state, person, todayStr) {
  const wk = weekKey(todayStr);
  const ws = weekState(state, wk);
  if (ws.paused) return null;
  const mine = ws.per[person];
  const other = PEOPLE.find((p) => p !== person);
  const dow = (new Date(todayStr + "T12:00:00").getDay() + 6) % 7; // Mon=0
  if (mine.done) {
    return ws.complete
      ? "今個星期你哋兩個都完成晒喇，世界著晒燈，叻！🐾"
      : `你做完晒喇，等埋${PERSON_LABEL[other]}，記得催下佢啦。`;
  }
  const missing = [];
  if (mine.free < 2) missing.push(`自由格仲差 ${2 - mine.free} 格`);
  if (mine.run < 1) missing.push("跑步格未做");
  const tail = missing.join("，");
  if (dow === 0) return `新一星期開始喇！今個星期 3 格等緊你，唔好等到星期日先嚟趕呀。🐱`;
  if (dow >= 5 && mine.run < 1) return `週末喇，30 分鐘跑步格仲未做，唔跑我唔俾你瞓㗎。🏃`;
  if (dow === 6) return `今日係今個星期最後機會喇：${tail}。做埋佢，火焰唔好斷呀！🔥`;
  if (ws.per[other].done) return `${PERSON_LABEL[other]}已經做完晒喇，得返你咋：${tail}。`;
  return `提提你，今個星期${tail}，10 分鐘就搞掂一格，唔好懶啦。🐾`;
}

// One-time reset epoch (2026-12-27): pre-launch test records are wiped
// once when a phone first opens v5.4. Higher epoch wins sync merge
// outright, so test data from a not-yet-updated phone cannot resurrect.
export const RESET_EPOCH = 1;
export function applyResetEpoch(raw) {
  const r = raw || {};
  if ((r.resetEpoch || 0) >= RESET_EPOCH) return r;
  return { ...emptyState(), me: r.me || null,
    reminderHour: typeof r.reminderHour === "number" ? r.reminderHour : 20,
    overageGranted: [] };
}

export function emptyState() {
  return {
    resetEpoch: RESET_EPOCH,
    me: null,
    checkins: [],
    deletedCheckins: [], // tombstones {id, deletedAt} so deletes sync
    hearts: [],
    freezesUsed: [],
    pauseWeeks: [],
    pauseWeekChanges: {}, // week -> {paused, updatedAt}; pauseWeeks is derived
    lastSeenStep: 0,
    joinedAt: {},
    rewardQueue: [],
    rewardBaselineStep: 0,
    overageGranted: null, // null = pre-v4, migrate silently
    reminderHour: 20,
  };
}

// ---------- v3: sprite state rules, tap flow, reward queue ----------

// Only the walk pose may translate; play/sit/sleep/idle are stationary.
export function canTranslate(pose) {
  return pose === "walk";
}

// Chasing a moving target: walk while far, stop and play in range,
// resume walking if the target moves away again (hysteresis avoids flicker).
export function chaseDecision(distance, currentPose) {
  if (currentPose === "play") return distance > 135 ? "walk" : "play";
  return distance < 92 ? "play" : "walk";
}

// Tap flow: first tap shows the name bubble, second tap on the same cat
// while the bubble is visible opens the encyclopedia.
export function nextTapAction(selectedCode, tappedCode, now, bubbleExpiresAt) {
  if (selectedCode === tappedCode && now < bubbleExpiresAt) return "open";
  return "show-name";
}

// Reward queue: one entry per unlock step (Phase 2 overage packages reuse
// the same shape with kind:"overage"). Entries are per-device; seen entries
// stay recorded so a celebration never replays.
export function makeReward(step, items, kind = "weekly") {
  return { id: `${kind}-${step}`, kind, step, items, seen: false, createdAt: Date.now() };
}

export function enqueueRewards(queue, rewards) {
  const out = [...(queue || [])];
  const ids = new Set(out.map((r) => r.id));
  for (const r of rewards) if (!ids.has(r.id)) out.push(r);
  return out;
}

export function pendingRewards(queue) {
  return (queue || []).filter((r) => !r.seen);
}

export function markRewardSeen(queue, id) {
  return (queue || []).map((r) => (r.id === id ? { ...r, seen: true } : r));
}

// Steps newly crossed between prevStep (exclusive) and newStep (inclusive),
// restricted to steps that actually unlock something.
export function crossedMilestones(prevStep, newStep, milestoneSteps) {
  if (newStep <= prevStep) return [];
  return milestoneSteps.filter((s) => s > prevStep && s <= newStep).sort((a, b) => a - b);
}

// Camera framing: unlocked radius grows with progress so the world visibly
// expands. Centre is the flower-shop plaza.
export function unlockedRadius(step, maxStep = 25) {
  const t = Math.min(1, Math.max(0, step / maxStep));
  return Math.round(540 + 620 * Math.pow(t, 0.72));
}

// ---------- v4 Phase 2: overage packages, records, timeline ----------

// Every 3 extra sessions earn one mystery package (and one freeze slot,
// counted separately by freezeBank). Packages never accelerate cat unlocks.
export function packagesDue(extras) {
  return Math.floor(Math.max(0, extras) / 3);
}
export function overageTrack(state, todayStr) {
  const extras = totalExtras(state, todayStr);
  return { extras, into: extras % 3, need: 3 - (extras % 3), due: packagesDue(extras) };
}

// Random facility not yet granted; when the pool is exhausted, cycle to
// the least-upgraded facility as an "upgrade" instead of a duplicate.
export function pickFacility(poolIds, granted, rand = Math.random) {
  const counts = new Map(poolIds.map((id) => [id, 0]));
  for (const g of granted || []) if (counts.has(g.facilityId)) counts.set(g.facilityId, counts.get(g.facilityId) + 1);
  const min = Math.min(...counts.values());
  const candidates = poolIds.filter((id) => counts.get(id) === min);
  const facilityId = candidates[Math.floor(rand() * candidates.length) % candidates.length];
  return { facilityId, level: min + 1 };
}

// Grant any packages now due beyond those already granted. Returns the
// newly granted entries (empty when nothing new). World only grows:
// deleting check-ins never claws a granted facility back.
export function grantDuePackages(granted, extras, poolIds, dateStr, rand = Math.random) {
  const out = [...(granted || [])];
  const fresh = [];
  while (out.length < packagesDue(extras)) {
    const pick = pickFacility(poolIds, out, rand);
    const entry = { facilityId: pick.facilityId, level: pick.level, pkg: out.length + 1, date: dateStr };
    out.push(entry); fresh.push(entry);
  }
  return { granted: out, fresh };
}

// Normalise a check-in record (migration + edits): fill Phase 2 fields
// without losing anything from older versions.
export function normaliseCheckin(c) {
  const ts = c.ts || Date.now();
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  return {
    ...c,
    ts,
    updatedAt: typeof c.updatedAt === "number" ? c.updatedAt : ts,
    date: c.date || dateKey(d),
    time: c.time || `${p(d.getHours())}:${p(d.getMinutes())}`,
    customType: c.customType || "",
    note: c.note || "",
    distanceKm: typeof c.distanceKm === "number" && c.distanceKm > 0 ? c.distanceKm : null,
  };
}
export function migrateRecords(checkins) {
  return (checkins || []).map(normaliseCheckin);
}

// ---------- shared-state sync merge ----------
// Per-device fields never leave the phone; everything else is household
// state both phones converge on. Merge must be commutative and idempotent
// so the two phones (and realtime echoes of a phone's own push) settle on
// the same state instead of resurrecting edits/deletes from a stale copy.
const PER_DEVICE = ["me", "lastSeenStep", "rewardQueue", "rewardBaselineStep", "reminderHour"];
export function sharedState(state) {
  const out = { ...state };
  for (const k of PER_DEVICE) delete out[k];
  return out;
}

export function mergeSharedState(local, remote) {
  let L = local || {}, R = remote || {};
  const epoch = Math.max(L.resetEpoch || 0, R.resetEpoch || 0);
  if ((L.resetEpoch || 0) < epoch) L = { resetEpoch: epoch };
  if ((R.resetEpoch || 0) < epoch) R = { resetEpoch: epoch };
  const out = { ...L, resetEpoch: epoch };

  // Check-ins: same id -> newer updatedAt wins (edits propagate).
  const byId = new Map();
  for (const c of [...(R.checkins || []), ...(L.checkins || [])].map(normaliseCheckin)) {
    const prev = byId.get(c.id);
    if (!prev || (c.updatedAt || 0) > (prev.updatedAt || 0) ||
        ((c.updatedAt || 0) === (prev.updatedAt || 0) && canonical(c) > canonical(prev)))
      byId.set(c.id, c);
  }
  // Tombstones: union, latest delete per id; a delete newer than the
  // record's last edit removes it on both phones (no resurrection).
  const tomb = new Map();
  for (const t of [...(R.deletedCheckins || []), ...(L.deletedCheckins || [])]) {
    if (!t || !t.id) continue;
    if (!tomb.has(t.id) || t.deletedAt > tomb.get(t.id).deletedAt) tomb.set(t.id, t);
  }
  out.deletedCheckins = [...tomb.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  out.checkins = [...byId.values()]
    .filter((c) => !(tomb.has(c.id) && tomb.get(c.id).deletedAt >= (c.updatedAt || 0)))
    .sort((a, b) => (a.ts - b.ts) || String(a.id).localeCompare(String(b.id)));

  const unionBy = (a, b, key) => {
    const m = new Map();
    for (const x of [...(b || []), ...(a || [])]) if (x && !m.has(key(x))) m.set(key(x), x);
    return [...m.values()];
  };
  out.hearts = unionBy(L.hearts, R.hearts, (h) => h.id)
    .sort((a, b) => ((a.ts || 0) - (b.ts || 0)) || String(a.id).localeCompare(String(b.id)));
  out.freezesUsed = unionBy(L.freezesUsed, R.freezesUsed, (f) => `${f.week}|${f.person}|${f.slot}`)
    .sort((a, b) => `${a.week}|${a.person}|${a.slot}`.localeCompare(`${b.week}|${b.person}|${b.slot}`));

  // Pause toggles: latest change per week wins, so un-pausing propagates.
  // Legacy pauseWeeks (pre-sync) count as changes at time 0.
  const changes = {};
  const seed = (src) => {
    for (const w of src.pauseWeeks || [])
      if (!changes[w]) changes[w] = { paused: true, updatedAt: 0 };
    for (const [w, ch] of Object.entries(src.pauseWeekChanges || {}))
      if (!changes[w] || (ch.updatedAt || 0) >= (changes[w].updatedAt || 0)) changes[w] = ch;
  };
  seed(R); seed(L);
  out.pauseWeekChanges = changes;
  out.pauseWeeks = Object.keys(changes).filter((w) => changes[w].paused).sort();

  out.joinedAt = { ...(R.joinedAt || {}) };
  for (const [k, v] of Object.entries(L.joinedAt || {}))
    if (!out.joinedAt[k] || v < out.joinedAt[k]) out.joinedAt[k] = v;

  // Overage grants only grow; merge by package number. Concurrent grants
  // of the same package resolve deterministically so both phones agree.
  if (Array.isArray(L.overageGranted) || Array.isArray(R.overageGranted)) {
    const pkgs = new Map();
    for (const g of [...(R.overageGranted || []), ...(L.overageGranted || [])]) {
      const prev = pkgs.get(g.pkg);
      const wins = !prev || String(g.date) < String(prev.date) ||
        (String(g.date) === String(prev.date) && String(g.facilityId) < String(prev.facilityId));
      if (wins) pkgs.set(g.pkg, g);
    }
    out.overageGranted = [...pkgs.values()].sort((a, b) => a.pkg - b.pkg);
  } else {
    out.overageGranted = null;
  }
  return out;
}

// Canonical JSON (sorted keys) for "did the merge change anything" checks.
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

// History grouped by week (newest week first) with per-type totals.
export function historyGrouped(state, person, todayStr) {
  const h = historyFor(state, person, todayStr);
  const weeks = [];
  const byWeek = new Map();
  for (const e of h.entries) {
    if (!byWeek.has(e.week)) { const w = { week: e.week, entries: [], minutes: 0 }; byWeek.set(e.week, w); weeks.push(w); }
    const w = byWeek.get(e.week);
    w.entries.push(e); w.minutes += e.minutes;
  }
  const byType = {};
  for (const e of h.entries) {
    const key = e.type === "other" && e.customType ? `other:${e.customType}` : e.type;
    byType[key] = byType[key] || { type: e.type, label: e.customType || "", sessions: 0, minutes: 0, distanceKm: 0 };
    byType[key].sessions += 1; byType[key].minutes += e.minutes;
    if (e.distanceKm) byType[key].distanceKm += e.distanceKm;
  }
  return { ...h, weeks, byType: Object.values(byType).sort((a, b) => b.minutes - a.minutes) };
}

// Completed weeks in chronological order with an approximate completion
// date (latest check-in date inside that week) for the timeline.
export function completedWeekDates(state, todayStr) {
  return weekRange(state, todayStr)
    .filter((w) => weekState(state, w).complete)
    .map((w, i) => {
      const dates = state.checkins.filter((c) => weekKey(c.date) === w).map((c) => c.date).sort();
      return { step: i + 1, week: w, date: dates.length ? dates[dates.length - 1] : w };
    });
}

// Future timeline entries: ONLY the next `count` milestone steps, as
// anonymous silhouettes — no names, types, or total count leak.
export function futureSilhouettes(steps, milestoneSteps, count = 3) {
  return milestoneSteps.filter((s) => s > steps).sort((a, b) => a - b)
    .slice(0, count).map(() => ({ silhouette: true }));
}

// ---------- overlay layer stack (Android back button) ----------
// Every overlay (sheet / celebration) is a layer. Opening pushes one
// history entry; back pops exactly the top layer; with no layers, back
// leaves the app as usual. Pure stack here so it is unit-testable;
// app.js binds it to DOM + history.
export function createLayerStack() {
  const stack = [];
  return {
    // Returns true if a new layer was pushed (caller pushes history).
    // Re-opening the layer already on top (e.g. timeline filter change)
    // is a no-op so back never lands on a duplicate.
    push(id, onClose) {
      if (stack.length && stack[stack.length - 1].id === id) return false;
      stack.push({ id, onClose });
      return true;
    },
    // Pop the top layer, running its onClose. Returns the entry or null.
    pop() {
      const entry = stack.pop() || null;
      if (entry && entry.onClose) entry.onClose();
      return entry;
    },
    // Close every layer (action completed). Returns how many were closed.
    closeAll() {
      let n = 0;
      while (stack.length) { this.pop(); n++; }
      return n;
    },
    top() { return stack.length ? stack[stack.length - 1] : null; },
    get depth() { return stack.length; },
    has(id) { return stack.some((e) => e.id === id); },
  };
}
