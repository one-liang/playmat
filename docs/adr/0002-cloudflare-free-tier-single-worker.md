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

額度依 2026-11-28 查詢的 Cloudflare 官方文件。官方文件有寫得不一致的地方，由 S1 在 2026-11-29 部署到 Cloudflare 實測，結果在下面「實測結果」一節。

### 每日額度

- Workers 和 Durable Objects 各有每天 10 萬次請求的額度，UTC 0 點（台灣早上 8 點）重置。超過額度會直接失敗，不會只是變慢，所以介面要準備說明畫面。
- 建立一條 WebSocket 連線算 1 次請求。收到的訊息每 20 則算 1 次請求，送出去的不算。每次 Alarm 觸發算 1 次請求。
- Durable Object 的 SQLite 每天可以寫 10 萬列、讀 500 萬列，整個帳號最多存 5 GB。刪除一列、排一次 Alarm 都算寫一列。
- 執行時間每天 13,000 GB-s，只在處理事件時計算，閒置、可以休眠的物件不計。一個操作只花約 1 ms CPU，這一項不會先用完。
- **最先碰到的是每天寫 10 萬列。** 所以每個操作只寫一列：快照本身已經包含紀錄，不另外為紀錄插一列。估計一局約 300 個操作，加上卡圖存入和刪除、Alarm，大約寫 400 到 500 列，一天可以打 200 局左右。

### 實測結果

| 項目 | 官方文件 | 實測 |
| --- | --- | --- |
| Worker 單次 CPU | 免費方案 10 ms | 連續三次各用掉約 1 到 1.5 秒都沒有被中斷，看起來有寬限，但不保證。 |
| Durable Object 單次 CPU | 預設 30 秒；另一處寫「和 Worker 相同」 | 單次用掉 5.7 秒仍然成功，不受 10 ms 限制。 |
| 一個牌桌操作的 CPU | 無 | 約 1 ms。內容是最壞的情況：從快照還原、套用操作、算出雙方的投影、轉成要送出的文字、產生新快照。 |
| 對局中段的快照大小 | 無 | 50,276 bytes。雙方各 60 張牌、場上 8 張、紀錄 300 多筆。 |
| SQLite 單筆上限 | 8 MB；另一處寫 `storage.put()` 只有 2 MB | SQL 的 BLOB、TEXT 和 `storage.put()` 都是約 8 MiB：8,388,609 bytes 成功，8,389,632 bytes 失敗（`SQLITE_TOOBIG`）。 |
| WebSocket 收訊上限 | 32 MiB | 32 MiB 減 1 KiB 成功；超過 32 MiB 連線會被關閉（1009）。 |
| 休眠 | 閒置約 10 秒 | 閒置 5 秒還在記憶體裡，10 秒以上每次都被移出。連線和 `serializeAttachment()` 存的資料都保留，閒置 130 秒連線還在。自動回應（`setWebSocketAutoResponse()`）不會喚醒物件，也不會讓它一直醒著。 |
| Alarm | 無 | 排在 1 到 90 秒後，伺服器端實際觸發晚 0 到 10 ms，用戶端收到通知晚 9 到 40 ms，沒有重試。物件休眠時也會被喚醒觸發，醒來後可以直接對還連著的 WebSocket 送訊息。 |

實測方式見 [spikes/s1-platform-limits/README.md](../../spikes/s1-platform-limits/README.md)，完整數字在 [results/2026-11-29.md](../../spikes/s1-platform-limits/results/2026-11-29.md)。要重測時，在 GitHub Actions 手動執行「S1 平台限制實測」。

### 設計上的決定

- **卡圖不分段。** 匯入時卡圖已經縮成 600 px 寬的 WebP，通常一兩百 KB；就算完全不壓縮也只有約 2 MB，不可能超過 8 MiB。所以每張卡圖在房間裡存成 SQLite 的一筆 BLOB，上傳時一張卡圖送一則 WebSocket 二進位訊息。
- **每個操作完成後存一份快照，不從頭重播。** Durable Object 不受 10 ms 限制，但閒置 10 秒就會休眠、清空記憶體，醒來要能馬上接著打。從快照還原只要約 1 ms；從頭重播的時間則隨操作數一直變長。
- **Worker 只做路由**，例如轉送 WebSocket 連線，不跑牌桌邏輯。就算 Worker 的 10 ms 限制哪天開始嚴格執行，也不受影響。
- **狀態一律存進 SQLite。** 每次醒來都會重新執行建構子，記憶體裡的東西都不見了。連線屬於哪位玩家，用 `serializeAttachment()` 記在連線上。
- **心跳用自動回應**，不喚醒物件。
- **計時一律用 Alarm。** `setTimeout` 會讓物件無法休眠，所以重連期限和關房都用 Alarm 排程，棋鐘用時間戳計算。Alarm 準到幾十毫秒以內，斷線 3 分鐘判棄權、雙方離開 10 分鐘關房都可以直接用。一個物件同時只能排一個 Alarm，要等的事情不只一件時，各自的到期時間存在 SQLite，Alarm 觸發時處理已經到期的，再排下一個最早的。
- 免費方案能不能用「每個分支自動產生預覽站」，官方沒寫清楚，所以測試站另外開一個獨立的 Worker。
