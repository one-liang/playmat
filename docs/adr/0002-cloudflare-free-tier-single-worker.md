# 全部部署在 Cloudflare 免費方案，用單一 Worker 加上每個房間一個 Durable Object

GitHub Pages 只能放靜態檔案，沒辦法保管牌局狀態。所以前端靜態檔案、API 和**房間**全部放在同一個 Cloudflare Worker：

- 靜態檔案的請求免費、不限量。
- 每個房間對應一個 Durable Object，牌局狀態存在它內建的 SQLite。
- 一次部署就全部更新，前後端在同一個網域。
- 以免費方案為前提設計。

## Considered Options

- **GitHub Pages 加上瀏覽器互連**（WebRTC，例如 PeerJS、Trystero）：不需要後端，但有些網路沒有中繼伺服器就連不上。而且狀態放在雙方的瀏覽器裡，藏不住**隱藏資訊**。
- **Firebase Realtime Database 或 Supabase Realtime**：本質上是資料同步，要藏住手牌得另外寫伺服器函式。另外，Supabase 的免費專案閒置一週就會被暫停。
- **Cloudflare Pages 加上一個獨立的 Worker**：要管兩個專案，還要處理跨網域請求，卻沒有換來對應的好處。

## Consequences

以下額度依 2026-11-28 查詢的 Cloudflare 官方文件：

- Workers 和 Durable Objects 各有每天 10 萬次請求的額度，UTC 0 點（台灣早上 8 點）重置。超過額度會直接失敗，不會只是變慢，所以介面要準備說明畫面。
- 建立一條 WebSocket 連線算 1 次請求。收到的訊息每 20 則算 1 次請求，送出去的不算。
- Workers 每次呼叫只有 10 ms 的 CPU 時間。Durable Object 是否適用同樣的限制，官方沒寫清楚，先照這個標準設計：每個操作完成後都存一份牌局快照，不從頭重播。
- 使用可以休眠的 WebSocket（Hibernation API）。
  - 休眠醒來時記憶體會清空，所以狀態一律存進 SQLite。
  - `setTimeout` 會讓物件無法休眠，所以重連期限和關房一律改用 Alarm 排程，棋鐘用時間戳計算。
- 免費方案能不能用「每個分支自動產生預覽站」，官方沒寫清楚，所以測試站另外開一個獨立的 Worker。
