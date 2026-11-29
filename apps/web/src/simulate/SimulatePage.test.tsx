import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { CollectionProvider } from '../collection/CollectionProvider';
import { importFiles } from '../collection/import';
import { CollectionStore } from '../collection/store';
import { fakeProcessor, imageFile, uniqueDbName } from '../collection/test-utils';
import { ToastProvider } from '../ui/Toast';
import { createLocalRunner } from './runner';
import { SimulatePage } from './SimulatePage';

interface DeckSpec {
  name: string;
  cards: [string, number][];
}

/** 匯入卡片（卡名就是檔名），可以加標籤，再組好牌組。回傳資料庫名稱和每副牌組的 id。 */
async function seed(decks: DeckSpec[], tags: Record<string, string[]> = {}) {
  const dbName = uniqueDbName();
  const store = await CollectionStore.open(dbName);
  const names = [...new Set(decks.flatMap((d) => d.cards.map(([n]) => n)))];
  await importFiles(
    names.map((n) => imageFile(`${n}.png`)),
    { store, processor: fakeProcessor() },
  );
  const cards = await store.listCards();
  const idOf = (n: string) => cards.find((c) => c.name === n)!.id;
  for (const [n, list] of Object.entries(tags)) await store.updateCard(idOf(n), { tags: list });
  const ids: string[] = [];
  for (const [i, deck] of decks.entries()) {
    const saved = await store.putDeck({
      id: crypto.randomUUID(),
      name: deck.name,
      profileId: 'basic',
      back: null,
      cards: deck.cards.map(([n, count]) => ({ cardId: idOf(n), count })),
      createdAt: i + 1,
      updatedAt: 0,
    });
    ids.push(saved.id);
  }
  store.close();
  return { dbName, ids };
}

function renderPage(dbName: string, deckId?: string) {
  return render(
    <ToastProvider>
      <CollectionProvider
        openStore={() => CollectionStore.open(dbName)}
        createProcessor={() => fakeProcessor()}
      >
        <SimulatePage deckId={deckId} createRunner={() => createLocalRunner({ seed: 7 })} />
      </CollectionProvider>
    </ToastProvider>,
  );
}

/** 60 張的牌組，其中 4 張火焰：抽 5 張至少 1 張火焰的機率是 1 − C(56,5)／C(60,5)。 */
const FIRE_DECK: DeckSpec = {
  name: '火焰牌組',
  cards: [
    ['火焰', 4],
    ['流水', 56],
  ],
};
const choose = (n: number, k: number) => {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
};

const result = (name: string) => screen.getByRole('group', { name });
const percentOf = (el: HTMLElement) => Number(/([\d.]+)%/.exec(el.textContent ?? '')![1]) / 100;
const finished = (runs: string) =>
  screen.findByText(new RegExp(`^模擬 ${runs} 次，用時 [\\d.]+ 秒$`), {}, { timeout: 3000 });

beforeEach(() => {
  window.localStorage.clear();
});

describe('起手模擬', () => {
  it('還沒有牌組時引導去組牌', async () => {
    renderPage(uniqueDbName());
    expect(
      await screen.findByText('還沒有牌組。先去組一副牌，再回來模擬起手。'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '前往牌組' })).toHaveAttribute('href', '#/decks');
  });

  it('新增條件後在背景模擬，機率跟理論值相符', async () => {
    const user = userEvent.setup();
    const { dbName } = await seed([FIRE_DECK]);
    renderPage(dbName);
    expect(await screen.findByText('開局：洗牌庫、抽 5 張')).toBeInTheDocument();
    expect(screen.getByText('牌組 60 張，起手手牌 5 張')).toBeInTheDocument();
    expect(
      screen.getByText('還沒有條件。新增一個卡名或標籤，看它出現在起手手牌的機率。'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '新增條件' }));
    expect(screen.getByLabelText('第 1 個條件的卡名')).toHaveValue('火焰');
    await finished('10,000');

    const exact = 1 - choose(56, 5) / choose(60, 5);
    expect(Math.abs(percentOf(result('第 1 個條件的機率')) - exact)).toBeLessThan(0.02);
    expect(result('第 1 個條件的機率')).toHaveTextContent(/平均 0\.3\d 張，誤差約上下 0\.9%/);
  });

  it('至少幾張、標籤條件與同時成立的機率；改條件會重新模擬', async () => {
    const user = userEvent.setup();
    const { dbName } = await seed(
      [
        {
          name: '小牌組',
          cards: [
            ['火焰', 4],
            ['流水', 4],
          ],
        },
      ],
      { 火焰: ['基本能量'], 流水: ['基本能量'] },
    );
    renderPage(dbName);
    await user.click(await screen.findByRole('button', { name: '新增條件' }));
    await user.click(screen.getByRole('button', { name: '新增條件' }));
    expect(screen.getByLabelText('第 2 個條件的卡名')).toHaveValue('流水');
    await finished('10,000');
    // 8 張抽 5 張：火焰和流水各至少 1 張是必然的
    expect(result('第 1 個條件的機率')).toHaveTextContent('100.0%');
    expect(result('以上條件同時成立的機率')).toHaveTextContent('100.0%');

    await user.selectOptions(screen.getByLabelText('第 2 個條件的類型'), '標籤');
    expect(screen.getByLabelText('第 2 個條件的標籤')).toHaveValue('基本能量');
    const atLeast = screen.getByLabelText('第 1 個條件至少幾張');
    await user.clear(atLeast);
    await user.type(atLeast, '4');
    await finished('10,000');
    // 抽到 4 張火焰：C(4,4)·C(4,1)／C(8,5) = 4／56
    expect(Math.abs(percentOf(result('第 1 個條件的機率')) - 4 / 56)).toBeLessThan(0.02);
    expect(result('第 2 個條件的機率')).toHaveTextContent('100.0%');

    await user.click(screen.getByRole('button', { name: '刪除第 2 個條件' }));
    expect(screen.queryByRole('group', { name: '以上條件同時成立的機率' })).not.toBeInTheDocument();
  });

  it('換牌組改用那副牌組的設定；牌不夠執行開局程序時說明原因', async () => {
    const user = userEvent.setup();
    const { dbName } = await seed([FIRE_DECK, { name: '三張', cards: [['火焰', 3]] }]);
    renderPage(dbName);
    await user.selectOptions(await screen.findByLabelText('牌組'), '三張（3 張）');
    expect(
      screen.getByText('「三張」只有 3 張，開局程序到第 2 步要用 5 張，先多加幾張再模擬。'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '再模擬一次' })).not.toBeInTheDocument();
  });

  it('模擬次數可以選；再模擬一次用同樣的設定重跑', async () => {
    const user = userEvent.setup();
    const { dbName } = await seed([FIRE_DECK]);
    renderPage(dbName);
    await user.selectOptions(await screen.findByLabelText('模擬次數'), '1,000 次');
    await user.click(screen.getByRole('button', { name: '新增條件' }));
    await finished('1,000');
    await user.click(screen.getByRole('button', { name: '再模擬一次' }));
    await finished('1,000');
    expect(screen.getByRole('button', { name: '再模擬一次' })).toBeEnabled();
  });

  it('從牌組頁過來時先選好那副牌組；設定會記住', async () => {
    const user = userEvent.setup();
    const { dbName, ids } = await seed([FIRE_DECK, { name: '小牌組', cards: [['流水', 10]] }]);
    const { unmount } = renderPage(dbName, ids[1]);
    expect(await screen.findByLabelText('牌組')).toHaveValue(ids[1]);
    await user.click(screen.getByRole('button', { name: '新增條件' }));
    expect(screen.getByLabelText('第 1 個條件的卡名')).toHaveValue('流水');
    await finished('10,000');
    unmount();

    renderPage(dbName);
    expect(await screen.findByLabelText('牌組')).toHaveValue(ids[1]);
    expect(screen.getByLabelText('第 1 個條件的卡名')).toHaveValue('流水');
    await finished('10,000');
    expect(result('第 1 個條件的機率')).toHaveTextContent('100.0%');
  });

  it('換到沒有那張牌的牌組時，條件保留並標明', async () => {
    const user = userEvent.setup();
    const { dbName } = await seed([FIRE_DECK, { name: '小牌組', cards: [['流水', 10]] }]);
    renderPage(dbName);
    await user.click(await screen.findByRole('button', { name: '新增條件' }));
    await user.selectOptions(screen.getByLabelText('牌組'), '小牌組（10 張）');
    const value = screen.getByLabelText('第 1 個條件的卡名');
    expect(value).toHaveValue('火焰');
    expect(within(value).getByRole('option', { name: '火焰（這副牌組沒有）' })).toBeInTheDocument();
    await finished('10,000');
    await waitFor(() => expect(result('第 1 個條件的機率')).toHaveTextContent('0.0%'));
  });
});
