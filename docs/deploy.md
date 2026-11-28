# 部署流程

playmat 部署在 Cloudflare Workers（免費方案）。同一個 Worker 同時提供前端的靜態檔和 `/api/*`。

| 環境 | Worker 名稱 | 由哪個分支部署 | 網址 |
| --- | --- | --- | --- |
| 測試站 | `playmat-staging` | `develop` | `https://playmat-staging.<你的子網域>.workers.dev` |
| 正式站 | `playmat` | `main` | `https://playmat.<你的子網域>.workers.dev` |

推送到 `develop` 或 `main` 時，GitHub Actions 的 CI 會先跑型別檢查、lint、單元測試、建置和端對端測試，全部通過才部署。設定檔在 [.github/workflows/ci.yml](../.github/workflows/ci.yml) 和 [apps/worker/wrangler.jsonc](../apps/worker/wrangler.jsonc)。

## 第一次設定（只有你能做）

部署需要兩個值放在 GitHub Secrets：Cloudflare 的 **API Token** 和 **Account ID**。還沒設定以前，CI 的「部署」工作會顯示一個警告並略過，不會失敗。

整個流程大約 5 分鐘。

### 1. 開通 workers.dev 子網域

1. 登入 [Cloudflare 主控台](https://dash.cloudflare.com/)。沒有帳號的話，註冊免費方案就可以。
2. 從左側選單打開「Workers & Pages」。
3. 第一次進來時，Cloudflare 會請你設定一個 `workers.dev` 子網域，例如 `your-name`。之後的網址就是 `https://playmat-staging.your-name.workers.dev`。

已經有子網域的話，跳過這一步。

### 2. 複製 Account ID

Account ID 在下面任一個地方：

- 「Workers & Pages」頁面右側的「Account details」區塊。
- 瀏覽器網址列 `dash.cloudflare.com/` 後面那串 32 個字元的英數字。

先把它貼到記事本，第 4 步會用到。

### 3. 建立 API Token

1. 打開 [Account API tokens](https://dash.cloudflare.com/?to=/:account/api-tokens) 頁面。
2. 按「Create Token」。
3. 在範本清單找到「Edit Cloudflare Workers」，按「Use template」。
4. 「Account Resources」選「Include」和你的帳號。
5. 「Zone Resources」選「Include」、「All zones from an account」和你的帳號。我們沒有用自訂網域，這一項只是範本必填。
6. 按「Continue to summary」，再按「Create Token」。
7. 複製畫面上的 Token。**它只會顯示這一次**，關掉就看不到了；弄丟的話刪掉重建一個就好。

這個 Token 可以部署你帳號下的 Worker，不要貼到聊天室、程式碼或 issue 裡。

### 4. 放進 GitHub Secrets

**用網頁：**

1. 打開 repo 的 [Settings → Secrets and variables → Actions](https://github.com/one-liang/ptcg-gg/settings/secrets/actions)。
2. 按「New repository secret」，名稱填 `CLOUDFLARE_API_TOKEN`，值貼上第 3 步的 Token，按「Add secret」。
3. 再按一次「New repository secret」，名稱填 `CLOUDFLARE_ACCOUNT_ID`，值貼上第 2 步的 Account ID。

**或用 GitHub CLI**（會請你貼上值，畫面上不會顯示）：

```powershell
gh secret set CLOUDFLARE_API_TOKEN --repo one-liang/ptcg-gg
```

```powershell
gh secret set CLOUDFLARE_ACCOUNT_ID --repo one-liang/ptcg-gg
```

名稱要一字不差，全部大寫。

### 5. 觸發第一次部署

重跑 `develop` 最近一次的 CI，或推一個新的 commit 到 `develop`：

```powershell
gh run rerun (gh run list --repo one-liang/ptcg-gg --branch develop --workflow CI --limit 1 --json databaseId --jq '.[0].databaseId') --repo one-liang/ptcg-gg
```

跑完以後確認：

- `https://playmat-staging.<你的子網域>.workers.dev/` 打得開 playmat 首頁。
- `https://playmat-staging.<你的子網域>.workers.dev/api/health` 回 `{"ok":true,...}`。

## 之後的部署

- 合併到 `develop` 就自動更新測試站。
- 正式站在發佈時更新：從 `develop` 開 `release/<版本>` 分支，合到 `main` 以後自動部署 `playmat`。

## 在自己的電腦部署

一般不需要，CI 會處理。真的要手動部署時，先登入 Wrangler 再部署：

```powershell
pnpm --filter @playmat/worker exec wrangler login
```

```powershell
pnpm --filter @playmat/web build; pnpm --filter @playmat/worker run deploy:staging
```

## 疑難排解

| 狀況 | 原因與處理 |
| --- | --- |
| 「部署」工作出現「略過部署」的警告 | Secrets 還沒設，或名稱拼錯。回到第 4 步檢查。 |
| `Authentication error [code: 10000]` | Token 的權限或帳號不對。照第 3 步重建一個 Token，更新 `CLOUDFLARE_API_TOKEN`。 |
| 提示要先設定 `workers.dev` 子網域 | 回到第 1 步。 |
| 網址打開是 Cloudflare 的錯誤頁 | 剛部署完可能要等幾十秒；再確認 CI 的「部署測試站」步驟有成功。 |
| 想停用某個 Token | 回到 Account API tokens 頁面刪掉它，再照第 3、4 步換一個新的。 |
