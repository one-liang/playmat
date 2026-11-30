# 共用元件改用 shadcn，外觀沿用原本的設計 token

使用者在 2026-11-30 指定樣式套件改用 shadcn。shadcn 不是安裝進來的元件庫，而是把元件原始碼（Radix UI 加 Tailwind CSS）複製進專案，之後由我們自己維護。這次只換共用元件的底層，外觀照 DESIGN.md 不變：

- shadcn 元件放在 `apps/web/src/components/ui/`，樣式改成 DESIGN.md 的規格；顏色名稱在 `@theme` 裡對到 `tokens.css` 的設計 token。
- `apps/web/src/ui/` 的按鈕、對話框、選單、分頁、輸入欄位、標籤、面板保留原本的寫法，裡面改用 shadcn 元件，所以各頁面不用跟著改。
- 頁面和牌桌的版面樣式繼續用 CSS Modules。

## Considered Options

- **改用 shadcn 預設的外觀**：黑白灰、沒有琥珀色，DESIGN.md 要整份重寫，也違反「唯一的強調色只用在三個地方」這條規則，所以沒有採用。
- **所有樣式一次改成 Tailwind**：牌桌的版面、拖曳、各種尺寸的排版都要重做和重測，換來的只是寫法一致，所以先不做，之後改到哪個畫面再換。
- **通知改用 shadcn 的 Sonner**：要多加一個套件，現有的通知已經符合需求，所以保留自己的實作，只改用同一套 Tailwind 樣式。

## Consequences

- 對話框、選單、分頁的鍵盤操作和焦點管理改由 Radix 負責：對話框會鎖住焦點，選單可以打字跳到項目。
- 打包後的 JS 多了約 43 kB（gzip），主要是 Radix 的定位和焦點管理。
- 同一個專案裡有 Tailwind 和 CSS Modules 兩種寫法。Modules 不在任何 cascade layer 裡，會蓋過 Tailwind 的 base 和 utilities，頁面的樣式照舊優先。
- Tailwind 的 preflight 會拿掉連結底線、把 svg 改成區塊元素，`global.css` 把這兩點還原成瀏覽器預設，夾在文字裡的圖示和連結才跟以前一樣。
- 新加的 shadcn 元件要先照 DESIGN.md 的「Implementation（shadcn）」改過樣式才能用。
