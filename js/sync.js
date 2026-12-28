// Optional Supabase sync. Without config the app runs fully local-first.
// With config: email/password auth, one shared household row (jsonb state),
// realtime updates between the two phones, push subscription storage.
import { sharedState } from "./logic.js";
const cfg = window.CATWORLD_CONFIG || {};
export const syncConfigured = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey);

let client = null;
let householdId = null;

export async function initSync(onRemoteState, onStatus) {
  if (!syncConfigured) { onStatus("未接雲端：而家係本機模式（資料存喺呢部機）。接 Supabase 後兩部機即時同步，步驟見 README。"); return null; }
  try {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    client = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    const { data: { session } } = await client.auth.getSession();
    if (!session) { onStatus("雲端已設定，請登入。"); return client; }
    await attach(onRemoteState, onStatus);
    return client;
  } catch (e) {
    onStatus("雲端連接失敗，暫時用本機模式：" + e.message);
    return null;
  }
}

async function attach(onRemoteState, onStatus) {
  const { data, error } = await client.from("cw_household").select("id,state").limit(1);
  if (error) { onStatus("讀取雲端失敗：" + error.message); return; }
  if (data && data.length) {
    householdId = data[0].id;
    // Empty cloud state still goes through merge so this phone's local
    // records upload immediately instead of waiting for its next check-in.
    onRemoteState(data[0].state || {});
  } else {
    const { data: ins, error: e2 } = await client.from("cw_household").insert({ state: null }).select("id").single();
    if (e2) { onStatus("建立家庭失敗：" + e2.message); return; }
    householdId = ins.id;
    onRemoteState({});
  }
  client.channel("cw-household")
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "cw_household", filter: `id=eq.${householdId}` },
      (payload) => { if (payload.new.state) onRemoteState(payload.new.state); })
    .subscribe();
  onStatus("雲端同步已連接 ✅");
}

export async function signIn(email, password, onRemoteState, onStatus) {
  if (!client) return;
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) { onStatus("登入失敗：" + error.message); return; }
  await attach(onRemoteState, onStatus);
}

let pushTimer = null;
export function pushState(state) {
  if (!client || !householdId) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    await client.from("cw_household").update({ state: sharedState(state), updated_at: new Date().toISOString() }).eq("id", householdId);
  }, 600);
}

export async function savePushSubscription(sub, person) {
  if (!client || !person) return false;
  const { error } = await client.from("cw_push").upsert(
    { endpoint: sub.endpoint, subscription: sub.toJSON(), person, updated_at: new Date().toISOString() },
    { onConflict: "endpoint" });
  return !error;
}

// Fire-and-forget partner event push via the push-notify edge function.
// Deduped server-side by eventKey, so retries/realtime echoes are safe.
export function notifyPartner(event) {
  if (!client) return;
  client.functions.invoke("push-notify", { body: { kind: "event", ...event } }).catch(() => {});
}
export async function sendTestPush(person) {
  if (!client) return false;
  const { data, error } = await client.functions.invoke("push-notify", { body: { kind: "test", person } });
  return !error && data && data.sent > 0;
}
