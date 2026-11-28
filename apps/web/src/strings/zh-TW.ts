/**
 * 介面文字：全站唯一的字串檔（見 PRD 3.11）。
 *
 * 規則：
 * - 不用 emoji。
 * - 中文句子用全形標點：，。、：；「」（）？！
 * - 不用「．」「・」「·」當分隔。
 * - 中文和英數之間加一個半形空白。
 *
 * 樣板裡的 {名稱} 會在執行時換成對應的內容。
 */
export const zhTW = {
  app: {
    name: 'playmat',
    building: '線上卡牌桌面建置中',
    protocolVersion: '協定版本 {n}',
  },

  log: {
    you: '你',
    someCards: '{n} 張牌',
    listSeparator: '、',

    draw: '{actor}抽了 {n} 張牌',
    drawList: '{actor}抽了 {n} 張牌：{cards}',
    shuffle: '{actor}洗了{zone}（{n} 張）',
    reveal: '{actor}公開了 {n} 張牌：{cards}',
    move: '{actor}把{card}從{from}放到{to}',
    moveWithin: '{actor}在{zone}移動了{card}',
    flip: '{actor}把{place}的{card}翻成{face}',
    rotate: '{actor}把{place}的{card}轉到 {deg} 度',
    rotateUpright: '{actor}把{place}的{card}轉正',
    attachUnder: '{actor}把{card}從{from}疊到{host}底下',
    attachOver: '{actor}把{card}從{from}放到{host}上面',

    placeTop: '{zone}最上面',
    placeBottom: '{zone}最下面',
    placeNth: '{zone}第 {n} 張',
    placeSlot: '{zone}第 {n} 格',
    placeUnder: '{card}底下',

    faceUp: '正面',
    faceDown: '背面',
    withAttached: '（連同底下 {n} 張牌）',
    noteFaceDown: '（背面朝上）',
    noteFaceUp: '（正面朝上）',
    noteOwnerOnly: '（只有{owner}看得到）',
  },
} as const;

export type Strings = typeof zhTW;
