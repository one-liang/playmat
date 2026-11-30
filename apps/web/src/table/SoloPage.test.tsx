import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { CollectionProvider } from '../collection/CollectionProvider';
import { importFiles } from '../collection/import';
import { CollectionStore } from '../collection/store';
import { fakeProcessor, imageFile, uniqueDbName } from '../collection/test-utils';
import { ToastProvider } from '../ui/Toast';
import { SoloPage } from './SoloPage';

/** 收藏裡放兩張卡，各組成一副 12 張的牌組。 */
async function seed() {
  const dbName = uniqueDbName();
  const store = await CollectionStore.open(dbName);
  await importFiles([imageFile('火焰.png'), imageFile('流水.png')], {
    store,
    processor: fakeProcessor(),
  });
  const cards = await store.listCards();
  for (const name of ['火焰', '流水']) {
    const card = cards.find((c) => c.name === name)!;
    await store.putDeck({
      id: crypto.randomUUID(),
      name: `${name}牌組`,
      profileId: 'basic',
      back: null,
      cards: [{ cardId: card.id, count: 12 }],
      createdAt: Date.now(),
      updatedAt: 0,
    });
  }
  store.close();
  return dbName;
}

function renderPage(dbName: string) {
  return render(
    <ToastProvider>
      <CollectionProvider
        openStore={() => CollectionStore.open(dbName)}
        createProcessor={() => fakeProcessor()}
      >
        <SoloPage />
      </CollectionProvider>
    </ToastProvider>,
  );
}

/** 選好牌組和暱稱，阿哲在下方先攻。 */
async function startGame(user: ReturnType<typeof userEvent.setup>) {
  const bottom = await screen.findByRole('group', { name: '下方玩家' });
  const top = screen.getByRole('group', { name: '上方玩家' });
  await user.clear(within(bottom).getByLabelText('暱稱'));
  await user.type(within(bottom).getByLabelText('暱稱'), '阿哲');
  await user.selectOptions(within(bottom).getByLabelText('牌組'), '火焰牌組（12 張）');
  await user.clear(within(top).getByLabelText('暱稱'));
  await user.type(within(top).getByLabelText('暱稱'), '小美');
  await user.selectOptions(within(top).getByLabelText('牌組'), '流水牌組（12 張）');
  await user.click(screen.getByRole('button', { name: '開始' }));
  await screen.findByRole('main', { name: '牌桌' });
}

const handOf = (name: string) =>
  within(screen.getByRole('region', { name: `${name}的手牌` })).queryAllByRole('button');
const log = () => screen.getByRole('complementary', { name: '對戰紀錄' });
/** 工具列上的回合數；紀錄裡的回合分隔線是段落，不會對到。 */
const turn = (n: number) => screen.getByText(`第 ${n} 回合`, { selector: 'span' });
const logLine = (text: RegExp) =>
  within(log()).getAllByText((_, el) => el?.tagName === 'P' && text.test(el.textContent ?? ''));
const areaOf = (name: string) => screen.getByRole('group', { name: `${name}的區域` });

beforeEach(() => {
  window.localStorage.clear();
});

describe('單人牌桌', () => {
  it('選好兩副牌組開局：雙方各抽 5 張，紀錄寫出抽牌', async () => {
    const user = userEvent.setup();
    renderPage(await seed());
    await startGame(user);

    expect(turn(1)).toBeInTheDocument();
    expect(handOf('阿哲')).toHaveLength(5);
    expect(handOf('阿哲')[0]).toHaveAccessibleName('火焰，手牌區');
    expect(handOf('小美')).toHaveLength(5);
    expect(within(areaOf('阿哲')).getByRole('region', { name: '牌庫，7 張' })).toBeInTheDocument();
    expect(logLine(/^阿哲抽了 5 張牌/)).toHaveLength(1);
    expect(logLine(/^小美抽了 5 張牌/)).toHaveLength(1);
  });

  it('從牌庫的選單抽牌，結束回合換對方，撤回再回到原本的回合', async () => {
    const user = userEvent.setup();
    renderPage(await seed());
    await startGame(user);

    await user.click(within(areaOf('阿哲')).getByRole('button', { name: '阿哲的牌庫操作' }));
    await user.click(
      within(screen.getByRole('menu', { name: '牌庫' })).getByRole('menuitem', { name: /抽 1 張/ }),
    );
    expect(handOf('阿哲')).toHaveLength(6);

    await user.click(within(log()).getByRole('button', { name: '阿哲結束回合' }));
    expect(turn(2)).toBeInTheDocument();
    expect(within(log()).getByRole('button', { name: '小美結束回合' })).toBeInTheDocument();

    await user.click(within(log()).getByRole('button', { name: /撤回上一步/ }));
    expect(turn(1)).toBeInTheDocument();
    expect(within(log()).getByRole('button', { name: '阿哲結束回合' })).toBeInTheDocument();
    expect(handOf('阿哲')).toHaveLength(6);
  });

  it('選一張手牌按 X 丟到棄牌區', async () => {
    const user = userEvent.setup();
    renderPage(await seed());
    await startGame(user);

    await user.click(handOf('阿哲')[0]!);
    expect(handOf('阿哲')[0]).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('x');
    expect(handOf('阿哲')).toHaveLength(4);
    const discard = within(areaOf('阿哲')).getByRole('region', { name: '棄牌區，1 張' });
    expect(within(discard).getByRole('button', { name: '火焰，棄牌區' })).toBeInTheDocument();
  });

  it('牌桌畫面的標題；擲硬幣的結果關掉後焦點回到擲硬幣按鈕', async () => {
    const user = userEvent.setup();
    renderPage(await seed());
    await startGame(user);
    expect(screen.getByRole('heading', { level: 1, name: '單人牌桌' })).toBeInTheDocument();

    const coin = screen.getByRole('button', { name: '擲硬幣' });
    await user.click(coin);
    const badge = (await screen.findByText(/^(正面|反面)$/)).closest<HTMLElement>(
      '[role="status"]',
    )!;
    await user.click(within(badge).getByRole('button', { name: '關閉' }));
    expect(screen.queryByText(/^(正面|反面)$/)).not.toBeInTheDocument();
    expect(coin).toHaveFocus();
  });

  it('搜尋牌庫：按看完了面板消失，焦點回到牌庫的選單按鈕', async () => {
    const user = userEvent.setup();
    renderPage(await seed());
    await startGame(user);

    const deckMenu = within(areaOf('阿哲')).getByRole('button', { name: '阿哲的牌庫操作' });
    await user.click(deckMenu);
    await user.click(screen.getByRole('menuitem', { name: '搜尋整疊' }));
    const look = await screen.findByRole('region', { name: /^阿哲搜尋牌庫/ });

    await user.click(within(look).getByRole('button', { name: '看完了' }));
    expect(screen.queryByRole('region', { name: /^阿哲搜尋牌庫/ })).not.toBeInTheDocument();
    expect(deckMenu).toHaveFocus();
  });

  it('認輸後顯示結果，再來一局用同樣的牌組重新開局', async () => {
    const user = userEvent.setup();
    renderPage(await seed());
    await startGame(user);
    await user.click(within(log()).getByRole('button', { name: '阿哲結束回合' }));

    await user.click(screen.getByRole('button', { name: '選單' }));
    await user.click(screen.getByRole('menuitem', { name: '阿哲認輸…' }));
    const confirm = screen.getByRole('dialog', { name: '阿哲認輸' });
    await user.click(within(confirm).getByRole('button', { name: '認輸' }));

    const result = await screen.findByRole('dialog', { name: '小美獲勝' });
    expect(within(result).getByText('阿哲認輸了。')).toBeInTheDocument();
    await user.click(within(result).getByRole('button', { name: '再來一局' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(turn(1)).toBeInTheDocument();
    expect(handOf('阿哲')).toHaveLength(5);
  });

  it('重新整理後牌局還在', async () => {
    const user = userEvent.setup();
    const dbName = await seed();
    const { unmount } = renderPage(dbName);
    await startGame(user);
    await user.click(within(log()).getByRole('button', { name: '阿哲結束回合' }));
    unmount();

    renderPage(dbName);
    await screen.findByRole('main', { name: '牌桌' });
    expect(turn(2)).toBeInTheDocument();
    expect(handOf('阿哲')).toHaveLength(5);
  });
});
