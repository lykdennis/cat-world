# 貓咪世界 · 夫妻運動習慣 PWA

香車街街市貓咪世界：每週每人 3 格（2 格自由 10 分鐘 + 1 格跑步 30 分鐘），
兩個人完成晒嗰個星期，世界就推進一步，新貓同新環境慢慢喺霧入面出現。

## 而家狀態（v1.0）
- 本機模式即刻玩得：版圖、打卡、每週格仔、火焰、超額換保底格、暫停週、
  補打卡（尋日）、心心鼓勵、圖鑑（未入住係剪影）、每日提醒文案。
- 資料存喺部機（localStorage），設定入面可以匯出/匯入 JSON 備份。
- 兩部機即時同步 + 每日推送：接 Supabase 之後啟動（下面步驟）。

## 安裝（Android Chrome）
1. 開 app 網址 → 右上「⋮」→「安裝應用程式」/「加到主畫面」。
2. 開 app → 設定 → 揀返「呢部機係邊個用」。
3. 設定 → 開啟推送通知（俾權限）。Samsung 機建議去系統設定將呢個 app
   嘅電池用量設做「不受限制」，通知先準時。

## 接 Supabase（兩部機同步 + 每日推送）
同結他點名 app 一樣嘅做法：
1. supabase.com 開新 project（Singapore 區、free plan），記低 database password（唔好貼出嚟）。
2. SQL Editor 貼上 `supabase/schema.sql` 執行。
3. Authentication → Users 開兩個帳戶（你同老婆各一個電郵+密碼）。
4. Project Settings → API：抄 Project URL 同 publishable/anon key，
   填入 `config.js`（只填 publishable key，唔好填 secret/service key），再部署。
5. 兩部機開 app → 設定 → 用各自帳戶登入同步。
6. 每日推送（進階）：產生 VAPID key pair
   （`npx web-push generate-vapid-keys`），public key 填入 `config.js` 嘅
   `vapidPublicKey`；private key 只放 Supabase Edge Function secrets
   （VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT），
   部署 `supabase/functions/daily-reminder`，再用 Supabase Cron 每小時觸發一次。
   函數會按每人設定嘅提醒時間發送，做完晒嗰個唔會再催。

## 開發
- 純靜態 PWA，無 build step。`python3 -m http.server` 就行到。
- 邏輯測試：`node tests/logic.test.mjs`
- Service worker 係 network-first，唔好改做 cache-first。
- 部署：`python3 deploy.py`（獨立 repo + GitHub Pages）。
