# 部署流程

playmat 部署在 Cloudflare Workers（免費方案）。同一個 Worker 同時提供前端的靜態檔和 `/api/*`。

| 環境 | Worker 名稱 | 由哪個分支部署 | 網址 |
| --- | --- | --- | --- |
| 測試站 | `playmat-staging` | `develop` | `https://playmat-staging.<你的子網域>.workers.dev` |
| 正式站 | `playmat` | `main` | `https://playmat.<你的子網域>.workers.dev` |

目前的正式站：<https://playmat.oneliang.workers.dev>；測試站：<https://playmat-staging.oneliang.workers.dev>。

推送到 `develop` 或 `main` 時，GitHub Actions 的 CI 會先跑型別檢查、lint、單元測試、建置和端對端測試，全部通過才部署。設定檔在 [.github/workflows/ci.yml](../.github/workflows/ci.yml) 和 [apps/worker/wrangler.jsonc](../apps/worker/wrangler.jsonc)。

## 第一次設定（只有你能做）

部署需要兩個值放在 GitHub Secrets：Cloudflare 的 **API Token** 和 **Account ID**。還沒設定以前，CI 的「部署」工作會顯示一個警告並略過，不會失敗。

整個流程大約 5 分鐘。

### 1. 開通 workers.dev 子網域

Worker 不用在主控台手動建立，不要按「Create application」。CI 第一次部署時會自動建立 `playmat-staging`，這一步只是確認帳號有 `workers.dev` 子網域。

1. 登入 [Cloudflare 主控台](https://dash.cloudflare.com/)。沒有帳號的話，註冊免費方案就可以。
2. 從左側選單打開「Workers & Pages」。
3. 第一次進來時，Cloudflare 會請你設定一個 `workers.dev` 子網域，例如 `your-name`。之後的網址就是 `https://playmat-staging.your-name.workers.dev`。

帳號裡已經有任何一個 Worker 的話，代表子網域早就開通了，跳過這一步。子網域不用特地記，部署完 CI 的「部署測試站」步驟會印出完整網址。

### 2. 複製 Account ID

Account ID 在下面任一個地方：

- 「Workers & Pages」頁面右側的「Account details」區塊。
- 瀏覽器網址列 `dash.cloudflare.com/` 後面那串 32 個字元的英數字。

先把它貼到記事本，第 4 步會用到。

### 3. 建立 API Token

1. 打開 [Account API tokens](https://dash.cloudflare.com/?to=/:account/api-tokens) 頁面。
2. 按「Create Token」。
3. 在範本清單點「Edit Cloudflare Workers」。新版主控台點下去就直接進入「Create a token」頁面，權限已經套好，不會有「Use template」按鈕；舊版主控台要再按一次「Use template」。
4. 在「Create a token」頁面：
   - **Token name：** 選填，建議改成好認的名字，例如 `playmat-github-actions`，之後要刪才找得到。
   - **Permission policies：** 不用動。範本已經包含所有網域的 Workers Routes Write，以及整個帳號的 Workers Scripts Write 等權限，部署 Worker 和 Durable Object 都夠用。我們沒有用自訂網域，網域那一條只是範本附帶的。
   - **Token expiration：** 選「No expiration」就可以。想保險一點選「1 year」，到期後部署會出現驗證錯誤，再照這一步重建一個。
   - **Client IP address filtering：** 留空。GitHub Actions 每次的 IP 都不一樣，填了 CI 會連不上。
5. 捲到最下面按「Continue to summary」，再按「Create Token」。
6. 複製畫面上的 Token。**它只會顯示這一次**，關掉就看不到了；弄丟的話刪掉重建一個就好。

這個 Token 可以部署你帳號下的 Worker，不要貼到聊天室、程式碼或 issue 裡。

### 4. 放進 GitHub Secrets

**用網頁：**

1. 打開 repo 的 [Settings → Secrets and variables → Actions](https://github.com/one-liang/playmat/settings/secrets/actions)。
2. 按「New repository secret」，名稱填 `CLOUDFLARE_API_TOKEN`，值貼上第 3 步的 Token，按「Add secret」。
3. 再按一次「New repository secret」，名稱填 `CLOUDFLARE_ACCOUNT_ID`，值貼上第 2 步的 Account ID。

**或用 GitHub CLI**（會請你貼上值，畫面上不會顯示）：

```powershell
gh secret set CLOUDFLARE_API_TOKEN --repo one-liang/playmat
```

```powershell
gh secret set CLOUDFLARE_ACCOUNT_ID --repo one-liang/playmat
```

名稱要一字不差，全部大寫。

### 5. 觸發第一次部署

重跑 `develop` 最近一次的 CI，或推一個新的 commit 到 `develop`：

```powershell
gh run rerun (gh run list --repo one-liang/playmat --branch develop --workflow CI --limit 1 --json databaseId --jq '.[0].databaseId') --repo one-liang/playmat
```

跑完以後確認：

- `https://playmat-staging.<你的子網域>.workers.dev/` 打得開 playmat 首頁。
- `https://playmat-staging.<你的子網域>.workers.dev/api/health` 回 `{"ok":true,...}`。

## 之後的部署

- 合併到 `develop` 就自動更新測試站。
- 正式站在發佈時更新：
  1. 從 `develop` 開 `release/<版本>` 分支，把三個套件 `package.json` 的 `version` 改成新版本。
  2. 用 `git merge --no-ff` 合到 `main`，在合併的 commit 打上 `v<版本>` 標籤，再合回 `develop`，刪掉 release 分支。
  3. 推送 `main` 和標籤以後，CI 通過就自動部署 `playmat`。
- 網站是 PWA，打開過的瀏覽器會把整個網站存起來。部署新版本後，使用者要等瀏覽器在背景下載完新版本、按畫面左下角的「重新整理」才會看到新版本（建置時產生的 `/sw.js` 帶著這一版所有檔案的清單，任何檔案改了就算新版本）。自己測試時想馬上看到新版本，可以在瀏覽器的開發人員工具清掉網站資料。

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
