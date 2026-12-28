// Cat World push notifications — one function, three kinds:
//   {kind:"event", eventKey, fromPerson, title, body, url}
//       Authenticated app call (partner check-in / heart). Sends to the
//       OTHER person's subscriptions. eventKey dedupes via cw_push_log.
//   {kind:"test", person}
//       Authenticated app call. Sends a test push to that person's phones.
//   {kind:"reminder"}
//       Cron call with header x-cron-secret = CRON_SECRET. Only acts in
//       the agreed HK slots (daily 20:30, Sat/Sun 10:30), only nags
//       whoever has not finished this week's slots, never on pause
//       weeks, deduped per person/day/slot so caps hold even if cron
//       fires twice. Quiet hours are structural: no other slot sends.
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET.
import webpush from "npm:web-push@3";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
function secretKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; }
  catch { return ""; }
}
function publishableKey(): string {
  const legacy = Deno.env.get("SUPABASE_ANON_KEY");
  if (legacy) return legacy;
  try { return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default ?? ""; }
  catch { return ""; }
}
const admin = createClient(SUPABASE_URL, secretKey());
webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT") ?? "mailto:lykdennis@muse.ai",
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

const PEOPLE = ["dennis", "wife"];
const LABEL: Record<string, string> = { dennis: "Dennis", wife: "Florence" };
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ---- HK time helpers (no Date locale parsing tricks) ----
function hkParts(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Hong_Kong", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday); // Mon=0
  return { date, dow, hour: +parts.hour, minute: +parts.minute };
}
function weekKey(dateStr: string) {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Mirrors js/logic.js personWeek (slots + freeze cover).
function personWeek(state: any, person: string, wk: string) {
  const mine = (state.checkins ?? [])
    .filter((c: any) => c.person === person && weekKey(c.date) === wk)
    .sort((a: any, b: any) => a.ts - b.ts);
  let free = 0, run = 0;
  for (const c of mine) {
    if (c.type === "run" && c.minutes >= 30 && !run) run = 1;
    else if (c.minutes >= 10 && free < 2) free++;
  }
  for (const f of state.freezesUsed ?? []) {
    if (f.person === person && f.week === wk) {
      if (f.slot === "run" && !run) run = 1;
      else if (f.slot === "free" && free < 2) free++;
    }
  }
  return { free, run, done: free >= 2 && run >= 1 };
}

async function claimLog(key: string): Promise<boolean> {
  const { error } = await admin.from("cw_push_log").insert({ event_key: key });
  return !error; // unique violation = already sent
}

async function sendTo(persons: string[], payload: { title: string; body: string; url?: string; tag?: string }) {
  const { data: subs } = await admin.from("cw_push").select("*").in("person", persons);
  let sent = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify(payload), { TTL: 3600 });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410)
        await admin.from("cw_push").delete().eq("endpoint", s.endpoint);
    }
  }
  return sent;
}

function reminderBody(state: any, person: string, wk: string, dow: number, slot: string) {
  if ((state.pauseWeeks ?? []).includes(wk)) return null;
  const mine = personWeek(state, person, wk);
  if (mine.done) return null; // finished: never nag
  const other = PEOPLE.find((p) => p !== person)!;
  const otherDone = personWeek(state, other, wk).done;
  const missing = [
    ...(mine.free < 2 ? [`自由格仲差 ${2 - mine.free} 格`] : []),
    ...(mine.run < 1 ? ["跑步格未做"] : []),
  ].join("，");
  if (slot === "weekend-morning")
    return `週末早晨 ☀️ 今個星期${missing}，趁早做埋佢啦。`;
  if (dow === 6) return `今日係今個星期最後機會喇：${missing}。做埋佢，火焰唔好斷呀！🔥`;
  if (dow === 5) return `星期六喇，${missing}，週末搞掂佢啦 🏃`;
  if (dow === 4) return `星期五喇，提提你今個星期${missing}，唔好留到星期日先趕呀 🐾`;
  if (dow === 0) return `新一星期開始喇！今個星期 3 格等緊你，唔好等到星期日先嚟趕呀。🐱`;
  if (otherDone) return `${LABEL[other]}已經做完晒喇，得返你咋：${missing}。`;
  return `提提你，今個星期${missing}，10 分鐘就搞掂一格，唔好懶啦。🐾`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const kind = body.kind ?? "reminder";

  if (kind === "reminder") {
    if (!Deno.env.get("CRON_SECRET") || req.headers.get("x-cron-secret") !== Deno.env.get("CRON_SECRET"))
      return json({ error: "unauthorized" }, 401);
    const { date, dow, hour, minute } = hkParts();
    const slot = hour === 20 && minute >= 25 && minute < 45 ? "evening"
      : (dow >= 5 && hour === 10 && minute >= 25 && minute < 45) ? "weekend-morning"
      : null;
    if (!slot) return json({ sent: 0, skipped: "outside reminder slots (quiet hours)" });
    const { data: hh } = await admin.from("cw_household").select("state").limit(1).single();
    const state = hh?.state ?? {};
    const wk = weekKey(date);
    let sent = 0;
    for (const person of PEOPLE) {
      const text = reminderBody(state, person, wk, dow, slot);
      if (!text) continue;
      if (!(await claimLog(`reminder:${person}:${date}:${slot}`))) continue; // cap: once per slot
      sent += await sendTo([person], { title: "小金提提你 🐱", body: text, url: "./?checkin=1", tag: "cat-world-reminder" });
    }
    return json({ sent, slot });
  }

  // event / test: must be a signed-in household member.
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(SUPABASE_URL, publishableKey(), {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);

  if (kind === "test") {
    if (!PEOPLE.includes(body.person)) return json({ error: "bad person" }, 400);
    const sent = await sendTo([body.person], {
      title: "貓咪世界通知測試 🐱", body: "收到呢個通知即係推送接通咗，小金會準時催你做運動 🐾",
      url: "./", tag: "cat-world-test",
    });
    return json({ sent });
  }

  if (kind === "event") {
    if (!PEOPLE.includes(body.fromPerson) || !body.eventKey) return json({ error: "bad event" }, 400);
    if (!(await claimLog(`event:${body.eventKey}`))) return json({ sent: 0, deduped: true });
    const other = PEOPLE.find((p) => p !== body.fromPerson)!;
    const sent = await sendTo([other], {
      title: String(body.title ?? "貓咪世界 🐱").slice(0, 80),
      body: String(body.body ?? "").slice(0, 200),
      url: "./", tag: "cat-world-event",
    });
    return json({ sent });
  }

  return json({ error: "unknown kind" }, 400);
});
