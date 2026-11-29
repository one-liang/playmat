import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type WebSocketRoute,
} from '@playwright/test';
import { cardPng, type Rgb } from './card-images';

/**
 * 雙人完整流程：兩個各自獨立的瀏覽器環境（收藏、牌組、房間憑證都分開），
 * 對本機的 Worker 走完建房、加入、選牌組、傳卡圖、開局、操作、斷線重連、再來一局。
 */

/** 內建設定檔開局時抽的張數。 */
const OPENING_HAND = 5;
/** 牌組裡每張卡片放幾張。 */
const COPIES = 2;
const DECK_NAME = '新牌組';

interface Card {
  name: string;
  color: Rgb;
}

interface Player {
  readonly name: string;
  readonly cards: readonly Card[];
  readonly context: BrowserContext;
  /** 關掉分頁再回來時會換成新的分頁。 */
  page: Page;
  /** 手牌張數，每一步之後雙方看到的都要跟這個一樣。 */
  hand: number;
}

const palette = (prefix: string, colors: readonly Rgb[]): Card[] =>
  colors.map((color, i) => ({ name: `${prefix} ${i + 1}`, color }));

async function newPlayer(
  browser: Browser,
  baseURL: string | undefined,
  name: string,
  cards: Card[],
  errors: string[],
): Promise<Player> {
  const context = await browser.newContext({ baseURL });
  // 任何一個分頁丟出沒接住的例外都算失敗
  context.on('weberror', (e) => errors.push(`${name}：${e.error().message}`));
  return { name, cards, context, page: await context.newPage(), hand: 0 };
}

/** 接管房間的 WebSocket，模擬網路中斷：切斷後的重連一律失敗，直到恢復為止。 */
async function cuttableNetwork(page: Page) {
  let online = true;
  const live = new Set<{ client: WebSocketRoute; server: WebSocketRoute }>();
  await page.routeWebSocket(/\/api\/rooms\/[^/]+\/ws$/, (ws) => {
    if (!online) {
      void ws.close();
      return;
    }
    live.add({ client: ws, server: ws.connectToServer() });
  });
  return {
    async cut() {
      online = false;
      for (const { client, server } of live) {
        // 通往伺服器的連線是在頁面裡開的，瀏覽器不接受 1001 這類關閉碼，帶了會關不掉，所以用預設值
        await server.close();
        await client.close();
      }
      live.clear();
    },
    restore() {
      online = true;
    },
  };
}

async function buildDeck({ page, cards }: Player) {
  await page.goto('/#/collection');
  await page.getByTestId('import-files').setInputFiles(
    cards.map((c) => ({
      name: `${c.name}.png`,
      mimeType: 'image/png',
      buffer: cardPng(c.color),
    })),
  );
  await expect(page.getByText(`匯入了 ${cards.length} 張卡片`, { exact: true })).toBeVisible();

  await page.goto('/#/decks');
  await page.getByRole('button', { name: '新增牌組' }).first().click();
  await expect(page).toHaveURL(/#\/decks\/[\w-]+$/);
  for (const card of cards) {
    const add = page.getByRole('button', { name: `加一張「${card.name}」` }).first();
    for (let n = 1; n <= COPIES; n++) {
      await add.click();
      await expect(page.getByLabel(`${card.name}：${n} 張`, { exact: true })).toBeVisible();
    }
  }
}

async function createRoom({ page, name }: Player): Promise<string> {
  await page.goto('/');
  await page.getByLabel('暱稱').fill(name);
  await page.getByRole('button', { name: '建立房間' }).click();
  await expect(page).toHaveURL(/#\/room\/[A-Z0-9]{6}$/);
  return page.url().split('/').pop()!;
}

async function joinRoom({ page, name }: Player, code: string) {
  await page.goto(`/#/room/${code}`);
  await page.getByLabel('暱稱').fill(name);
  await page.getByRole('button', { name: '加入房間' }).click();
  await expect(page.getByRole('heading', { name: `${name}（你）` })).toBeVisible();
}

/** 大廳裡某位玩家的狀態欄，雙方看到的內容一樣。 */
const seatPanel = (page: Page, owner: string) =>
  page.getByRole('region', { name: owner, exact: true });

async function chooseDeck({ page, cards }: Player) {
  await page
    .getByLabel('牌組', { exact: true })
    .selectOption({ label: `${DECK_NAME}（${cards.length * COPIES} 張）` });
  await expect(page.getByRole('button', { name: '準備好了', exact: true })).toBeEnabled();
}

const readyButton = (page: Page) => page.getByRole('button', { name: '準備好了', exact: true });

/** 對手猜硬幣，猜中的一方選先攻；硬幣是隨機的，回傳 [先攻, 後攻]。 */
async function tossAndStart(host: Player, guest: Player): Promise<[Player, Player]> {
  await guest.page.getByRole('button', { name: '猜正面' }).click();
  const hostChooses = host.page.getByRole('button', { name: '先攻', exact: true });
  await expect(
    hostChooses.or(host.page.getByText(`等待${guest.name}選先攻或後攻。`)),
  ).toBeVisible();
  const [first, second] = (await hostChooses.isVisible()) ? [host, guest] : [guest, host];
  await first.page.getByRole('button', { name: '先攻', exact: true }).click();
  host.hand = OPENING_HAND;
  guest.hand = OPENING_HAND;
  await expectHands([host, guest]);
  return [first, second];
}

/** 名牌上的手牌張數。 */
const handCount = (page: Page, owner: Player) =>
  page.getByRole('button', {
    name: `${owner.name}的手牌區操作，手牌 ${owner.hand}`,
    exact: true,
  });

/** 雙方看到的手牌張數都跟紀錄的一樣。 */
async function expectHands(players: readonly Player[]) {
  for (const viewer of players) {
    for (const owner of players) await expect(handCount(viewer.page, owner)).toBeVisible();
  }
}

/** 自由區裡的牌雙方都看得到正面，標籤就是卡名。 */
const fieldCard = (page: Page, owner: Player, card: string) =>
  page
    .getByRole('group', { name: `${owner.name}的區域` })
    .getByRole('button', { name: `${card}，自由區`, exact: true })
    .first();

/** 卡圖真的讀到了，而不是讀不到時改顯示的卡名。 */
async function expectImage(card: Locator) {
  const image = card.locator('img');
  await expect(image).toHaveAttribute('src', /^blob:/);
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
}

/** 把手牌最右邊那張（完整露出的那張）移到自由區，回傳卡名。 */
async function playFromHand(p: Player): Promise<string> {
  const card = p.page
    .getByRole('region', { name: `${p.name}的手牌` })
    .getByRole('button')
    .last();
  const label = (await card.getAttribute('aria-label')) ?? '';
  const name = label.replace(/，手牌區$/, '');
  expect(name).not.toBe(label);
  await card.click({ button: 'right' });
  await p.page.getByRole('menuitem', { name: '移到自由區', exact: true }).click();
  p.hand -= 1;
  await expect(fieldCard(p.page, p, name)).toBeVisible();
  return name;
}

async function draw(p: Player) {
  await p.page.getByRole('button', { name: `${p.name}的牌庫操作`, exact: true }).click();
  await p.page.getByRole('menuitem', { name: /^抽 1 張/ }).click();
  p.hand += 1;
}

const endTurnButton = (page: Page) => page.getByRole('button', { name: /結束回合$/ });

async function endTurn(active: Player, next: Player) {
  await endTurnButton(active.page).click();
  await expect(endTurnButton(next.page)).toBeEnabled();
  await expect(endTurnButton(active.page)).toBeDisabled();
}

const goneNotice = (page: Page, who: Player) =>
  page.getByText(new RegExp(`^${who.name}斷線了，.+內沒回來就算棄權。`));

test('兩位玩家從開房間打到再來一局', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const host = await newPlayer(
    browser,
    baseURL,
    '小安',
    palette('紅', [
      [220, 60, 60],
      [180, 40, 40],
      [140, 30, 30],
      [240, 120, 90],
    ]),
    errors,
  );
  const guest = await newPlayer(
    browser,
    baseURL,
    '小美',
    palette('藍', [
      [60, 90, 220],
      [40, 60, 170],
      [30, 40, 130],
      [110, 150, 240],
    ]),
    errors,
  );
  const network = await cuttableNetwork(guest.page);

  await test.step('各自匯入卡圖、組一副牌', async () => {
    await Promise.all([buildDeck(host), buildDeck(guest)]);
  });

  const code = await test.step('房主開房間，對手用房間代碼加入', async () => {
    const code = await createRoom(host);
    await joinRoom(guest, code);
    await expect(seatPanel(host.page, guest.name)).toContainText('已連線');
    return code;
  });

  await test.step('雙方選牌組、準備好、上傳卡圖', async () => {
    await chooseDeck(host);
    await chooseDeck(guest);
    const size = `${guest.cards.length * COPIES} 張，符合組牌規則`;
    await expect(seatPanel(host.page, guest.name)).toContainText(size);
    await readyButton(host.page).click();
    await expect(host.page.getByText(`等待${guest.name}準備好。`)).toBeVisible();
    await readyButton(guest.page).click();
    // 雙方的卡圖都傳到房間後才猜硬幣
    await expect(guest.page.getByRole('button', { name: '猜正面' })).toBeVisible();
  });

  const [first, second] = await test.step('猜硬幣、選先攻，開局雙方各抽 5 張', () =>
    tossAndStart(host, guest));

  const firstCard = await test.step('先攻打出一張牌、抽一張、結束回合', async () => {
    const card = await playFromHand(first);
    // 對手看得到這張牌的卡圖：卡圖從房間傳過去了
    await expectImage(fieldCard(second.page, first, card));
    await expectHands([first, second]);
    await draw(first);
    await expectHands([first, second]);
    await endTurn(first, second);
    return card;
  });

  const secondCard = await test.step('後攻打出一張牌，先攻看得到卡圖', async () => {
    const card = await playFromHand(second);
    await expectImage(fieldCard(first.page, second, card));
    await expectHands([first, second]);
    return card;
  });

  await test.step('對手網路中斷，恢復後自動重連', async () => {
    await network.cut();
    await expect(guest.page.getByText('連線中斷，正在重新連線…')).toBeVisible();
    await expect(goneNotice(host.page, guest)).toBeVisible();
    network.restore();
    await expect(guest.page.getByText('連線中斷，正在重新連線…')).toBeHidden({ timeout: 20_000 });
    await expect(goneNotice(host.page, guest)).toBeHidden();
    await expectImage(fieldCard(guest.page, first, firstCard));
    await expectImage(fieldCard(guest.page, second, secondCard));
    await expectHands([host, guest]);
  });

  await test.step('房主關掉分頁再打開，回到同一張牌桌', async () => {
    await host.page.close();
    await expect(goneNotice(guest.page, host)).toBeVisible();
    host.page = await host.context.newPage();
    await host.page.goto(`/#/room/${code}`);
    await expectHands([host, guest]);
    await expectImage(fieldCard(host.page, first, firstCard));
    await expectImage(fieldCard(host.page, second, secondCard));
    await expect(goneNotice(guest.page, host)).toBeHidden();
  });

  await test.step('重連後照常操作：後攻抽一張，雙方看到的張數一致', async () => {
    await draw(second);
    await expectHands([host, guest]);
  });

  await test.step('對手認輸，雙方按再來一局回到選牌組', async () => {
    await guest.page.getByRole('button', { name: '選單', exact: true }).click();
    await guest.page.getByRole('menuitem', { name: '認輸…', exact: true }).click();
    await guest.page
      .getByRole('dialog', { name: '認輸' })
      .getByRole('button', { name: '認輸', exact: true })
      .click();
    for (const p of [host, guest]) {
      await expect(p.page.getByRole('dialog', { name: `${host.name}獲勝` })).toBeVisible();
    }
    await host.page.getByRole('dialog').getByRole('button', { name: '再來一局' }).click();
    await expect(
      guest.page.getByRole('dialog').getByText(`${host.name}想再來一局。`),
    ).toBeVisible();
    await guest.page.getByRole('dialog').getByRole('button', { name: '再來一局' }).click();
    for (const p of [host, guest]) {
      await expect(p.page.getByText(`比分：${host.name} 1，${guest.name} 0`)).toBeVisible();
      await expect(p.page.getByText('確認牌組後按「準備好了」。')).toBeVisible();
    }
  });

  await test.step('沿用同一副牌開第二局', async () => {
    await readyButton(host.page).click();
    await expect(host.page.getByText(`等待${guest.name}準備好。`)).toBeVisible();
    await readyButton(guest.page).click();
    await tossAndStart(host, guest);
    for (const p of [host, guest]) {
      await expect(p.page.getByText(`房間 ${code}，第 2 局`)).toBeVisible();
    }
  });

  expect(errors).toEqual([]);
  await host.context.close();
  await guest.context.close();
});
