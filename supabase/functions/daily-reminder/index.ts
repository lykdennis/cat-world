// Daily reminder push. Deploy: supabase functions deploy daily-reminder
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)
// Schedule hourly with pg_cron / Supabase Cron hitting this function;
// it only sends to subscriptions whose reminder_hour matches current HK hour,
// and skips anyone who already finished their slots this week / paused weeks.
// NOTE: reminder wording logic mirrors js/logic.js reminderText (simplified here).
import webpush from "npm:web-push@3";
import { createClient } from "npm:@supabase/supabase-js@2";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")!, Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);

function hkNow() { return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Hong_Kong" })); }
function weekKey(d: Date) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); }

Deno.serve(async () => {
  const now = hkNow(), hour = now.getHours(), wk = weekKey(now);
  const { data: subs } = await supabase.from("cw_push").select("*").eq("reminder_hour", hour);
  const { data: hh } = await supabase.from("cw_household").select("state").limit(1).single();
  const state = hh?.state ?? { checkins: [], pauseWeeks: [], freezesUsed: [] };
  let sent = 0;
  for (const s of subs ?? []) {
    if ((state.pauseWeeks ?? []).includes(wk)) continue;
    const mine = (state.checkins ?? []).filter((c: any) => c.person === s.person && weekKey(new Date(c.date + "T12:00:00")) === wk);
    let free = 0, run = 0;
    for (const c of mine.sort((a: any, b: any) => a.ts - b.ts)) {
      if (c.type === "run" && c.minutes >= 30 && !run) run = 1;
      else if (c.minutes >= 10 && free < 2) free++;
    }
    const dow = (now.getDay() + 6) % 7;
    let body: string | null = null;
    if (free >= 2 && run) body = null; // done: no nagging
    else if (dow === 0) body = "新一星期開始喇！今個星期 3 格等緊你 🐱";
    else if (dow >= 5 && !run) body = "週末喇，30 分鐘跑步格仲未做 🏃";
    else if (dow === 6) body = "今日係今個星期最後機會，火焰唔好斷呀 🔥";
    else body = `提提你：自由格仲差 ${Math.max(0, 2 - free)} 格${run ? "" : "，跑步格未做"}，10 分鐘就搞掂一格 🐾`;
    if (!body) continue;
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify({ title: "小金提提你 🐱", body, url: "./?checkin=1" }));
      sent++;
    } catch (e: any) {
      if (e.statusCode === 404 || e.statusCode === 410)
        await supabase.from("cw_push").delete().eq("endpoint", s.endpoint);
    }
  }
  return new Response(JSON.stringify({ sent }), { headers: { "Content-Type": "application/json" } });
});
