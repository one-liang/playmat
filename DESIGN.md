---
name: playmat
description: 中性的線上卡牌桌面：深灰牌桌、純色牌墊、唯一的暖琥珀強調色，讓玩家自己的卡圖當主角。
colors:
  ground: "#1b1c1f"
  panel: "#24262a"
  raised: "#2d3035"
  raised-hover: "#363a40"
  mat: "#2a2f35"
  line: "#3a3d43"
  line-strong: "#4a4e55"
  text: "#ecedef"
  text-muted: "#a3a7ad"
  text-faint: "#7d828a"
  amber: "#f2b33d"
  amber-hover: "#f6c45f"
  amber-active: "#e0a22f"
  on-amber: "#1b1c1f"
  ok: "#4cc38a"
  danger: "#e5534b"
  danger-text: "#f27a73"
  marker-violet: "#a78bfa"
  marker-orange: "#f0883e"
  marker-blue: "#5aa9f5"
  marker-green: "#4cc38a"
  marker-pink: "#ec7fb8"
  marker-gray: "#a3a7ad"
typography:
  display:
    fontFamily: "Noto Sans TC Subset, Noto Sans TC, PingFang TC, Microsoft JhengHei, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.3
  headline:
    fontFamily: "Noto Sans TC Subset, Noto Sans TC, PingFang TC, Microsoft JhengHei, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.3
  title:
    fontFamily: "Noto Sans TC Subset, Noto Sans TC, PingFang TC, Microsoft JhengHei, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Noto Sans TC Subset, Noto Sans TC, PingFang TC, Microsoft JhengHei, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
    fontFeature: "tnum"
  label:
    fontFamily: "Noto Sans TC Subset, Noto Sans TC, PingFang TC, Microsoft JhengHei, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1
  caption:
    fontFamily: "Noto Sans TC Subset, Noto Sans TC, PingFang TC, Microsoft JhengHei, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  control: "6px"
  card: "6px"
  panel: "8px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
components:
  button-primary:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.amber-hover}"
  button-secondary:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.raised-hover}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "28px"
  chip:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
    padding: "0 8px"
    height: "24px"
  chip-turn:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
    rounded: "{rounded.pill}"
    padding: "0 8px"
    height: "24px"
  input:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "36px"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.panel}"
    padding: "16px"
  mat:
    backgroundColor: "{colors.mat}"
    rounded: "{rounded.panel}"
    padding: "8px"
---

# Design System: playmat

## Overview

**Creative North Star: "牌桌讓位給牌"**

playmat 是一張安靜的深灰牌桌。介面像店裡那張用了很久的好桌子：平、穩、不搶戲，所有顏色和形狀都退到後面，讓玩家自己匯入的卡圖站到前面。熟手要的是快：每個操作都有快捷鍵、右鍵選單和拖放；新手要的是不迷路：每個區域都寫著名稱和張數，隱藏資訊用一行字說清楚誰看得到。

密度是操作型工具的密度：小字級、緊湊的間距、標準的控制項，沒有裝飾性的插畫或大標題。深度只靠明暗分層，牌墊是一塊純色深石板，不做絨布、木紋或玻璃。唯一的彩度來自暖琥珀黃，而且只出現在三個地方，所以一眼就能找到「現在輪到誰、我選了什麼、下一步按哪裡」。

確認過不要的方向：後台管理系統的冷表格、照片質感的木紋或綠絨布、任何現有卡牌遊戲的配色和卡框、emoji、霓虹發光、毛玻璃。

**Key Characteristics:**

- 深灰明暗分層，牌墊是獨立的一層石板灰。
- 唯一的強調色是暖琥珀黃，只用在目前回合、目前選取、主要按鈕。
- 牌是畫面上最大、最亮的東西；下方手牌最大。
- 狀態不只靠顏色：選取有外框、停用降低對比、隱藏資訊有文字說明。
- 只有浮出的選單、對話框、放大預覽有陰影。
- 動畫只做功能性的短動作（約 0.2 秒），系統開啟減少動態效果時全部關閉。

## Colors

一組由深到淺的冷灰，加上一個暖琥珀黃當唯一的強調色；成功和錯誤色只用在狀態，不當裝飾。

### Primary

- **暖琥珀黃**（amber）：目前回合的標籤、目前選取的牌的外框、每個畫面唯一的主要按鈕（例如「結束回合」「開始」「再來一局」）。刻意比常見的卡牌遊戲黃偏橘、偏暖，也不搭配藍色。滑過時變亮（amber-hover），按下時變深（amber-active），上面的字用介面底色（on-amber）。

### Neutral

- **介面底**（ground）：整個應用程式的底色，也是輸入框的底。
- **面板灰**（panel）：工具列、側邊的對戰紀錄、選單、對話框。
- **浮起灰**（raised）：次要按鈕、標籤、空牌位的底；滑過時用 raised-hover。
- **牌墊石板灰**（mat）：雙方牌墊。比面板略帶藍，讓牌墊讀起來是一塊獨立的桌面。
- **分隔線**（line）：1px 分隔線、面板邊框；line-strong 用在區域虛線框、選單和對話框的邊框、計數器標籤的邊框。
- **主要文字**（text）、**次要文字**（text-muted，標籤、說明、區域名稱）、**淡文字**（text-faint，只用在停用狀態、裝飾圖示、輸入框的提示字和大字，在面板上對比只有 3.9:1；說明、計數、提示這類資訊性的小字一律用 text-muted）。

### Status

- **成功綠**（ok）：準備好了、操作成功。
- **錯誤紅**（danger）：錯誤框線、危險按鈕的框；當小字用時改用較亮的 danger-text，在面板上對比 5.6:1。

### Markers

- 卡片上的標記色點：紫、橘、藍、綠、粉、灰六色，彼此在深色底上分得開，而且都不是琥珀黃，不跟強調色搶。

### Named Rules

**The Three Places Rule.** 琥珀黃只出現在三個地方：目前回合、目前選取、主要按鈕。計數器、標記、連結、圖示、焦點外框一律不用黃色。

**The Neutral Focus Rule.** 鍵盤焦點外框用淺色的主要文字色（2px 實線），不佔用強調色，所以「焦點」和「選取」永遠分得開。

**The Focus Never Drops Rule.** 畫面上的東西消失時，焦點一定要有去處，不能掉回頁首：換頁時移到新頁面的標題；空狀態、新手提示消失時移到頁面標題；牌換了區域就跟著牌走，牌不見了（例如放回牌庫）就移到原本那一區的選單按鈕；查看牌庫的面板關掉回到那一疊的選單按鈕，擲硬幣、擲骰子的結果收起來回到工具列上的按鈕；清單裡的項目移動或刪除後焦點跟著項目走，刪光了移到「新增」；對話框關掉回到打開它的元素；處理中的按鈕不停用（用 aria-disabled），焦點留在原地。

## Typography

**Body Font:** 思源黑體子集（Noto Sans TC Subset，400 與 600 兩個字重，網站自帶），後援 Noto Sans TC、PingFang TC、微軟正黑體、system-ui。

**Character:** 一套字體、兩個字重，靠字級和粗細分層級。全站預設等寬數字，張數、計數器、回合數上下對齊不跳動。

### Hierarchy

- **Display**（600，1.75rem，行高 1.3）：首頁的產品名稱。
- **Headline**（600，1.375rem，行高 1.3）：頁面標題（收藏、牌組），對局結果的勝負。
- **Title**（600，1rem 到 1.125rem，行高 1.3）：工具列的產品名、對話框標題、面板標題。
- **Body**（400，0.875rem，行高 1.55）：介面預設字級，對戰紀錄、選單項目、表單。
- **Label**（600，0.8125rem）：按鈕、欄位標籤、名牌上的張數標籤。
- **Caption**（400，0.75rem）：區域裡隱藏資訊那行說明、標記名稱、快捷鍵提示。

### Named Rules

**The Fixed Ladder Rule.** 整個介面只用一套固定字級階梯（0.75、0.8125、0.875、1、1.125、1.375、1.75rem，約 1.125 倍）。牌上的計數器和標記是唯一的例外：跟著牌的寬度縮放，但有上下限。

**The Chinese Text Rule.** 介面文字只有繁體中文，用全形標點，不用「．」「・」「·」當分隔，中文和英數字之間加半形空白，不用 emoji。所有介面文字集中在一個字串檔，由測試檢查。

## Layout

牌桌畫面是固定的操作版面：上方 48px 工具列（左邊產品名和模式、正中間回合數、右邊擲硬幣、擲骰子、快捷鍵、選單），中間牌桌主區，右側 320px 對戰紀錄面板，紀錄底部固定放「撤回上一步」和琥珀色的「結束回合」。

- **雙方鏡像：** 對手在上、自己在下，整個版面轉 180 度互為鏡像；名牌貼在牌墊的上下邊緣，中線是 1px 分隔線。
- **牌墊格線：** 依牌桌設定檔的格線排區域，格線間隔 8px；區域是 1px 虛線框，左上角是「名稱、箭頭、張數」，需要時下面一行寫隱藏資訊。
- **牌的大小由版面算出：** 依牌桌主區的寬高，從大往小找第一個放得下的尺寸。牌堆最小，場上的牌照自由區的高度算（放得下兩排），下方手牌最大（牌堆的 1.9 倍）；上方手牌最小。放得下時畫面不捲動，最小的牌都放不下時（手機）牌墊給出最小尺寸，讓主區捲動而不是互相重疊；這時一開始先捲到自己這一方，自己的牌墊整塊看得到、手牌從底下露出一截。
- **下方手牌沉到畫面底下：** 平常只露出上面六成，滑過、選取或用鍵盤移到時整張浮起。
- **斷點：** 寬度 72rem 以下（平板橫放），對戰紀錄收成右側抽屜，「撤回」和「結束回合」只放在工具列；40rem 以下（手機直放）工具列只留圖示，各頁上方的導覽連結收進一顆寫著目前頁面的按鈕；26rem 以下拿掉產品名。
- **觸控：** 依指標判斷，不看螢幕寬度。手指操作時小按鈕的點擊範圍往上下撐到 44px、版面不動；輸入框的字至少 16px，免得 iOS 聚焦時放大整頁；點牌只選取、不跳出放大預覽，長按叫出操作選單，說明文字把「右鍵」換成「長按」。
- **矮畫面：** 對話框的標題和底部按鈕固定，中間的內容捲動。
- **間距節奏：** 4px 為單位（4、8、12、16、20、24、32、40），控制項之間 4 到 8px，面板內距 16px。

## Elevation & Depth

整個系統是平的，深度靠明暗分層：介面底最深，面板、浮起元素、牌墊依序變亮。靜止的東西都沒有陰影，牌也沒有。只有「浮在其他東西上面」的元素才有陰影：右鍵選單、對話框、卡圖放大預覽、提示訊息。牌堆的厚度用後面兩層錯開的邊線表示，不用陰影。

### Shadow Vocabulary

- **浮出陰影**（`box-shadow: 0 12px 32px rgb(0 0 0 / 0.5), 0 2px 8px rgb(0 0 0 / 0.35)`）：選單、對話框、放大預覽、提示訊息。

### Named Rules

**The Float-Only Shadow Rule.** 只有浮出來、蓋在別的東西上面的元素有陰影。面板、牌墊、牌、按鈕都是平的。

## Shapes

圓角溫和而一致：面板、牌墊、區域、選單、對話框 8px；牌和控制項 6px；標籤、計數器、標記是完整的膠囊形。分隔一律用 1px 線。

虛線有固定的意思：牌墊上的虛線框代表「可以放牌的區域」，拖曳時能放的區域改成實線並亮起、其他區域變暗。因此牌桌上的停用按鈕用實線框，不用虛線，免得看起來像空格位。

## Components

### Buttons

- **Shape:** 溫和圓角（6px），高度 36px，小尺寸 28px。
- **Primary:** 琥珀黃底、介面底色的字，每個畫面最多一顆。滑過變亮，按下變深並下沉 1px。
- **Secondary:** 浮起灰底、1px 分隔線框、主要文字色；滑過換 raised-hover 和 line-strong。
- **Ghost:** 透明底、次要文字色；滑過出現浮起灰底、文字變亮。工具列的工具都是這種。
- **Danger:** 透明底、錯誤紅框、較亮的錯誤紅字。
- **Disabled:** 去掉填色、淡文字、line-strong 框（牌桌畫面用實線）。
- **Loading:** 圖示換成轉圈，標上 aria-busy 和 aria-disabled，擋掉點擊但不停用，鍵盤焦點留在按鈕上。
- **Focus:** 2px 淺色外框，不用強調色。

### Chips

- **Style:** 膠囊形、浮起灰底、1px 分隔線框，0.8125rem 字。
- **Count:** 介面底色、line-strong 框、粗體等寬數字，用在名牌上的手牌張數。
- **Turn:** 琥珀黃底的「目前回合」，是名牌上唯一的黃色。

### Cards / Containers

- **Panel:** 面板灰、1px 分隔線框、8px 圓角；標頭 44px 高、下緣 1px 線，內距 16px。
- **Mat:** 牌墊石板灰、8px 圓角，雙方中間 1px 中線。
- **Zone:** 1px line-strong 虛線框、8px 圓角，左上角是區域名稱按鈕（點了開區域操作選單）和張數。

### Inputs / Fields

- **Style:** 介面底色、1px 分隔線框、6px 圓角、36px 高；標籤在上方，次要文字色粗體。
- **Focus:** 框線變成次要文字色，加 2px 淺色焦點外框。
- **Error:** 錯誤紅框線，說明文字用 danger-text。

### Navigation

- **Toolbar:** 面板灰、下緣 1px 線、48px 高。產品名用 Title 字級，模式名稱用次要文字並以 1px 直線隔開，回合數置中粗體。窄畫面工具只留圖示，名稱給螢幕報讀器。
- **Page nav:** 各頁上方的導覽列，目前頁面的連結文字變亮、底部一條琥珀色短線。手機直放時連結收進一顆寫著目前頁面的按鈕，按了在導覽列下面展開一欄連結，目前頁面改成左邊一小段琥珀色直線；點連結、換頁、Escape 或點外面都會收起。

### Menus and Dialogs

- **Menu:** 面板灰、line-strong 框、8px 圓角、浮出陰影，項目 32px 高；每個操作右邊標出快捷鍵。用鍵盤移到的項目除了浮起灰底，再加 2px 淺色內框（浮起灰跟面板只差一點點）。
- **Hint（新手提示）:** 浮起灰底、1px 分隔線框、8px 圓角，左邊次要文字色的燈泡圖示，標題粗體、內文次要文字色，右下角一顆「知道了」。按了就不再出現（記在瀏覽器裡）。首頁有一則「第一次使用」的步驟，牌桌的對戰紀錄上方有一則操作說明（跟著「隱藏操作提示」一起關）。
- **Dialog:** 同樣的面板與陰影，寬度最多 28rem；開啟時焦點進到第一個輸入框，焦點鎖在對話框裡，關閉後回到開啟它的按鈕。

### Implementation（shadcn）

- 共用元件用 shadcn，底層是 Radix UI，原始碼在 `apps/web/src/components/ui/`，樣式已經改成這份規格；各頁面透過 `apps/web/src/ui/` 的包裝元件使用，寫法跟以前一樣。
- 顏色名稱對照在 `apps/web/src/ui/global.css` 的 `@theme`：shadcn 的 `primary` 是琥珀色，`accent` 是滑過時的浮起灰（不是強調色），`border` 是分隔線，`ring` 是焦點外框的淺色。
- 新增 shadcn 元件時用 `pnpm dlx shadcn@latest add <名稱>`，加進來後要：把 `cn` 改成從 `@/lib/utils` 匯入；字重只用 400 和 600（字型子集只有這兩種）；焦點用 2px 淺色外框，不用 ring；只有浮出的元件有陰影；動畫時間用 `--duration` 系列，關閉時不做動畫。
- 對話框用 margin 置中，不用 translate(-50%)，文字才不會落在半個像素上變糊。
- Tailwind 的滑過效果只在有滑鼠的裝置出現，平板點過之後按鈕不會一直亮著。
- 提示訊息在對話框上方也看得到，點提示不會把對話框關掉。
- 頁面和牌桌的版面還是 CSS Modules。Modules 不在任何 layer 裡，會蓋過 Tailwind，頁面要微調元件時直接傳 className。

### Demo Cards（示範卡片）

- 收藏是空的時候可以載入的 12 張原創卡片：紅、藍、綠三色乘上圓形、方形、三角形、菱形。
- 卡面：米白紙色底、深色細外框，左上卡名、右上編號，中間淺色點狀網格底上一個大幾何圖形，下方一行說明和深色膠囊「示範卡片」，右下角小圖形。執行時用 canvas 畫，字型用介面的思源黑體子集。
- 刻意不模仿任何現有卡牌遊戲的卡框：沒有血量、屬性、招式欄，也沒有稀有度標記。

### Table Card（招牌元件）

- **Card:** 63 × 88 的比例、6px 圓角，玩家的卡圖填滿整張；沒有自己的牌背時用內建的中性牌背（石板灰兩色菱格紋加中間菱形徽記，不用強調色）。
- **Selected:** 2px 琥珀黃外框，外推 2px，左上角一個琥珀黃的打勾圓點（不只靠外框顏色）；手牌選取時整張浮起。選取中的牌又有鍵盤焦點時，外面再多一圈淺色。
- **Counter:** 右上角深色膠囊、line-strong 框、粗體等寬數字；跟著牌的寬度縮放。
- **Marker:** 左下角深色膠囊，色點加名稱；牌太窄時只留色點和名稱第一個字。
- **Rotated:** 橫放的牌，計數器和標記不跟著轉，照樣正著讀。
- **Drag:** 拖曳時原位置留下 35% 透明度的牌，只有擁有者能放的區域亮起，其他變暗。

## Do's and Don'ts

### Do:

- **Do** 把琥珀黃（#f2b33d）限制在目前回合、目前選取、主要按鈕三個地方。
- **Do** 讓牌當畫面上最大、最亮的東西：牌的尺寸由版面算出，下方手牌最大。
- **Do** 用明暗分層表示深度：介面底、面板、浮起元素、牌墊各一層，分隔用 1px 線。
- **Do** 每個狀態都配上顏色以外的線索：選取外框和打勾圓點、停用降低對比、隱藏資訊的一行說明、窄牌上的標記首字、選了的標籤篩選前面的勾、牌組編輯切換鈕底部的線、選中的標記顏色裡的勾。
- **Do** 數字一律用等寬數字，字級只用固定階梯。
- **Do** 每個動畫都在 0.2 秒左右，並在減少動態效果時關閉。

### Don't:

- **Don't** 在計數器、標記、連結、圖示或焦點外框上用黃色。
- **Don't** 用照片質感的木紋、綠色絨布、霓虹發光或毛玻璃。
- **Don't** 沿用任何現有卡牌遊戲或遊戲 logo 的配色、卡框和介面風格。
- **Don't** 在牌桌上用虛線表示停用或裝飾；虛線只代表可以放牌的區域。
- **Don't** 給靜止的面板、牌墊、牌或按鈕加陰影。
- **Don't** 在介面文字裡用 emoji，或用「．」「・」「·」當分隔。
