# 貓咪世界 · 夫妻運動習慣 PWA

香車街街市貓咪世界：每週每人 3 格（2 格自由 10 分鐘 + 1 格跑步 30 分鐘），
兩個人完成晒嗰個星期，世界就推進一步，新貓同新環境慢慢出現。

## 而家狀態（v4.0，第二期）
- 超額獎勵：超額運動即刻有貓群慶祝＋進度提示；每超額 3 次開一個
  神秘包裹（㩒卡打開，隨機唔重複嘅互動設施，例如軟墊、紙箱城堡、
  飲水噴泉、玩具籃、燈籠串、蝴蝶花園、吊床、貓草花槽，貓會走去用），
  同時換 1 格保底格分開顯示。超額唔會加快貓解鎖。舊版超額次數升級時
  靜靜換返相應設施，唔彈慶祝；設施池開晒之後變升級版，唔重複派花。
- 詳細紀錄：打卡可展開詳細（日期時間、其他自訂、跑步距離、備註
  留言俾對方），唔填都得；紀錄按星期分組、有類型總計，自己嘅紀錄
  可以改/刪（刪前確認），對方備註睇得到。
- 貓咪世界旅程：㩒進度條入去，過去解鎖有日期/圖/名（㩒入圖鑑或飛去
  版圖），超額設施粉紅色分開，未來只 show 下 3 個剪影「？？？」。
- 第一期內容（v3.5 版圖/慶祝）保留如下。
- RPG 城鎮版圖（疏落版）：直街直路，舖頭正面對鏡頭（2D RPG
  正投影，天台帶約三成、門面約七成，冇斜面），素材本身闊過高、
  矮實淨，唔再上下拉長；舖頭之間有巷、花槽、草坪隔開，密度疏落，
  大約一半綠化（公園、草坪、樹穴樹）、一半石屎（闊行人路、路壆、
  瀝青馬路中線），行人路同馬路上面冇花冇草；版圖邊開揚草地樹，
  得頂部遠處少量唐樓影，唔圍邊。花店喺主街中心，鏡頭開局影近主街，
  解鎖越多拉得越遠，可拖動／雙指縮放，有「返中心」「全貌」掣。
  未解鎖位置係草地樹林，冇霧、冇劇透剪影。
- 香港唐樓地舖風環境插圖（`img/env/*.webp`）：馬賽克磚、
  帆布篷、通花鐵閘/捲閘、冷氣機、水管、光管、膠箱膠凳；每區一套
  主題色（花店深青綠、改衣店牛仔藍、水果店橄欖/芥末、肉檔磚紅、
  琴行胡桃木/深藍、藥材店深木/藥草綠、水喉店石板藍），唔七彩、
  唔少女風；招牌字係 HTML overlay；榕樹/樟樹/花槽樹三款輪換；
  Q 版貓 sprite 統一 340 畫布同腳底錨點，拎走烘焙影同小金 play 嘅草叢；
  只有 walk 姿勢會移動，play／坐／瞓原地做，唔鏡像正面／play 圖。
- 㩒貓第一次出名牌，名牌未消失前再㩒先開圖鑑；平時唔 show 名。
- 完成週任解鎖新嘢會彈全屏慶祝：貓群慶祝、獎勵卡由剪影揭曉、
  「去版圖睇」飛去新嘢位置高亮。獎勵 queue 存喺部機，未睇嘅下次開
  app 先彈，每部機只彈一次；v2 升級唔會重播舊解鎖。
- 本機模式即刻玩得：打卡、每週格仔、火焰、超額換保底格、暫停週、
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
6. 推送通知（v5.7，VAPID public key 已填入 `config.js`）：
   a. SQL Editor 執行 `supabase/push-migration.sql`（加 cw_push_log 去重表）。
   b. Edge Functions → Secrets 加 VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY /
      VAPID_SUBJECT / CRON_SECRET（值喺 workspace/cat-world/private/push-secrets.txt，
      唔入 repo）。
   c. Edge Functions → Deploy a new function → Via Editor，名 `push-notify`，
      貼上 `supabase/functions/push-notify/index.ts` 全文，Deploy。
      Deploy 後入 function Settings 將 **Verify JWT 關閉**（cron 冇用戶 JWT；
      函數自己驗：事件/測試要登入用戶、reminder 要 x-cron-secret，唔係公開任call）。
   d. Integrations → Cron 開兩個 job，Type 揀 Supabase Edge Function，
      Function `push-notify`，Method POST，Body `{"kind":"reminder"}`，
      Header 加 `x-cron-secret: <CRON_SECRET 值>`：
      - `cat-world-reminder-evening`：`30 12 * * *`（UTC = 每日 20:30 HKT）
      - `cat-world-reminder-weekend`：`30 2 * * 6,0`（UTC = 週六日 10:30 HKT）
   行為：對方打卡/俾心即刻通知另一人；定時提醒只催未完成嗰個，
   完成/暫停週唔催；每人每時段最多一次（cw_push_log 去重），
   其他時間唔發（靜音時段）。

## 開發
- 純靜態 PWA，無 build step。`python3 -m http.server` 就行到。
- 邏輯測試：`node tests/logic.test.mjs`（含 sprite 狀態、㩒貓流程、獎勵 queue）
- 環境素材重建（v3.4 闊身素材）：`python3 ../tools/make_v34_assets.py`
- Sprite 素材重建：`python3 ../tools/make_v3_assets.py sprites`
- Service worker 係 network-first，唔好改做 cache-first。
- v3.0.1 渲染修正（Samsung 縮放時淺藍格）：2400px 世界層唔好加
  compositor promotion hint；日夜 tint 喺 viewport 層、唔入縮放世界；
  actors/fx 係零尺寸 anchor 層；貓用 transform 移動；未解鎖 prop
  唔預先 decode 圖片。
- 部署：`python3 deploy.py`（獨立 repo + GitHub Pages）。
