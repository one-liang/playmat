# S1 平台限制實測

實測 Cloudflare 免費方案下 Worker 和 Durable Object 的實際限制，結論寫在 [ADR 0002](../../docs/adr/0002-cloudflare-free-tier-single-worker.md)，每次量測的完整數字放在 [results/](results/)。這裡的程式只用來量測，不是產品的一部分。

## 量什麼

| 項目 | 做法 |
| --- | --- |
| CPU 時間上限 | 對 Worker 和 Durable Object 送固定份量的純運算，逐步加重到失敗為止，每一階打三次。 |
| 牌桌操作的成本 | 用 table-core 模擬打了一段時間的對局，每個操作都做「還原快照、套用、算雙方投影、存新快照」，量一次請求能做幾個。 |
| 單筆資料大小 | 在 Durable Object 用 SQL 的 BLOB、TEXT 和 `storage.put()` 寫入不同大小的資料，再二分找出上限。 |
| WebSocket 收訊大小 | 從用戶端送出不同大小的二進位訊息。 |
| WebSocket 休眠 | 閒置不同秒數後送 ping，看物件有沒有被移出記憶體、連線和附加資料還在不在；另外測自動回應會不會讓物件一直醒著。 |
| Alarm 準時程度 | 排 1 到 90 秒後的 Alarm，記錄實際觸發比排定時間晚多少，以及等待期間物件有沒有休眠。 |

Worker 裡的時鐘在純運算時不會前進，所以 CPU 時間有兩個來源：

- `wrangler tail` 記下的每次呼叫的實際 CPU 毫秒。tail 是抽樣記錄，會漏掉一部分事件，表格裡的「-」就是沒記到。
- 量測腳本在 GitHub Actions 的機器上換算「多少次迭代等於 1 毫秒 CPU」。這只是大概的運算量：剛啟動、還沒被 JIT 最佳化的程式會慢上十倍左右，實際 CPU 以 tail 為準。

## 怎麼跑

在 GitHub Actions 手動執行「S1 平台限制實測」工作流程（工作流程檔要先合併到 `main` 才能手動執行），或在 `feature/s1-*` 分支改了量測程式後推送。它會：

1. 用 repo 的 Cloudflare Secrets 部署 `playmat-spike-s1`。
2. 開 `wrangler tail` 記錄每次呼叫。
3. 執行 `scripts/measure.mjs`，大約 6 分鐘。
4. 用 `scripts/summarize.mjs` 整理成表格，顯示在工作流程的摘要頁，原始資料存成 artifact `s1-results`。
5. 刪除 `playmat-spike-s1`。

在本機確認腳本能跑完（本機不會套用 Cloudflare 的限制，數字沒有參考價值）：

```powershell
pnpm --filter @playmat/spike-s1 dev --port 8799
```

```powershell
$env:S1_QUICK = '1'; node spikes/s1-platform-limits/scripts/measure.mjs http://127.0.0.1:8799 results.json
```
