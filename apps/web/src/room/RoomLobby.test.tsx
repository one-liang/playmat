import type { RoomAction, RoomView, SeatView } from '@playmat/table-core';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CollectionProvider } from '../collection/CollectionProvider';
import { importFiles } from '../collection/import';
import { CollectionStore } from '../collection/store';
import { fakeProcessor, imageFile, uniqueDbName } from '../collection/test-utils';
import { BASIC_PROFILE } from '../profiles/builtin';
import { ToastProvider } from '../ui/Toast';
import type { RoomConnection } from './connection';
import { RoomLobby } from './RoomLobby';
import type { UploadProblem } from './upload';

const seat = (name: string, patch: Partial<SeatView> = {}): SeatView => ({
  name,
  connected: true,
  forfeitAt: null,
  deck: null,
  ready: false,
  uploaded: false,
  rematch: false,
  ...patch,
});

const room = (patch: Partial<RoomView> = {}): RoomView => ({
  code: 'ABC234',
  profile: BASIC_PROFILE,
  phase: 'lobby',
  you: 0,
  players: [seat('阿哲'), seat('小美')],
  score: [0, 0],
  game: 1,
  toss: null,
  upload: null,
  clockMinutes: null,
  clock: null,
  now: 0,
  ...patch,
});

/** 收藏裡放一張帶標籤的卡，組成一副 12 張的牌組。 */
async function seed() {
  const dbName = uniqueDbName();
  const store = await CollectionStore.open(dbName);
  await importFiles([imageFile('火焰.png')], { store, processor: fakeProcessor() });
  const [card] = await store.listCards();
  await store.updateCard(card!.id, { tags: ['基本'] });
  await store.putDeck({
    id: 'deck-1',
    name: '火焰牌組',
    profileId: 'basic',
    back: null,
    cards: [{ cardId: card!.id, count: 12 }],
    createdAt: 0,
    updatedAt: 0,
  });
  store.close();
  return { dbName, imageId: card!.imageId };
}

function renderLobby(
  view: RoomView,
  dbName = uniqueDbName(),
  uploadProblem: UploadProblem | null = null,
) {
  const act = vi.fn((action: RoomAction) => {
    void action;
    return Promise.resolve(null);
  });
  const onRetryUpload = vi.fn();
  const connection = { act } as unknown as RoomConnection;
  const tree = (next: RoomView) => (
    <ToastProvider>
      <CollectionProvider
        openStore={() => CollectionStore.open(dbName)}
        createProcessor={() => fakeProcessor()}
      >
        <RoomLobby
          room={next}
          connection={connection}
          uploadProblem={uploadProblem}
          onRetryUpload={onRetryUpload}
        />
      </CollectionProvider>
    </ToastProvider>
  );
  const utils = render(tree(view));
  /** 伺服器送來新的房間狀態。 */
  const update = (next: RoomView) => utils.rerender(tree(next));
  return { act, onRetryUpload, update, ...utils };
}

describe('棋鐘設定', () => {
  it('房主在選牌組的階段設定棋鐘', async () => {
    const user = userEvent.setup();
    const { act } = renderLobby(room());
    const picker = screen.getByRole('combobox', { name: '棋鐘' });
    expect(picker).toHaveValue('');
    expect(within(picker).getByRole('option', { name: '關閉' })).toBeInTheDocument();
    await user.selectOptions(picker, '每人 20 分鐘');
    expect(act).toHaveBeenCalledWith({ type: 'clock', minutes: 20 });
  });

  it('對手只看得到設定；房主改了會跳出提示', () => {
    const { update } = renderLobby(room({ you: 1 }));
    expect(screen.queryByRole('combobox', { name: '棋鐘' })).not.toBeInTheDocument();
    expect(screen.getByText('棋鐘：關閉')).toBeInTheDocument();
    update(room({ you: 1, clockMinutes: 20 }));
    expect(screen.getByText('棋鐘：每人 20 分鐘')).toBeInTheDocument();
    expect(screen.getByText('阿哲把棋鐘改成每人 20 分鐘。')).toBeInTheDocument();
  });

  it('猜硬幣之後房主也不能再改', () => {
    renderLobby(room({ phase: 'toss', clockMinutes: 30 }));
    expect(screen.queryByRole('combobox', { name: '棋鐘' })).not.toBeInTheDocument();
    expect(screen.getByText('棋鐘：每人 30 分鐘')).toBeInTheDocument();
  });
});

describe('開局前的房間', () => {
  it('對手還沒加入時，下一步是分享連結和房間代碼', () => {
    renderLobby(room({ players: [seat('阿哲'), null] }));
    expect(screen.getByRole('heading', { name: '把連結傳給對手' })).toBeInTheDocument();
    expect((screen.getByLabelText('分享連結') as HTMLInputElement).value).toMatch(
      /#\/room\/ABC234$/,
    );
    expect(screen.getByText('等待對手加入')).toBeInTheDocument();
  });

  it('選牌組時送出每種卡片的卡圖識別碼、張數和標籤，再按準備好了', async () => {
    const user = userEvent.setup();
    const { dbName, imageId } = await seed();
    const { act, rerender } = renderLobby(room(), dbName);
    expect(screen.getByText('選一副牌組。')).toBeInTheDocument();

    await user.selectOptions(await screen.findByLabelText('牌組'), '火焰牌組（12 張）');
    expect(act).toHaveBeenCalledWith({
      type: 'deck',
      deck: {
        back: null,
        cards: [{ cardId: imageId, name: '火焰', count: 12, tags: ['基本'] }],
      },
    });

    const withDeck = room({
      players: [seat('阿哲', { deck: { total: 12, ok: true } }), seat('小美')],
    });
    rerender(
      <ToastProvider>
        <CollectionProvider
          openStore={() => CollectionStore.open(dbName)}
          createProcessor={() => fakeProcessor()}
        >
          <RoomLobby room={withDeck} connection={{ act } as unknown as RoomConnection} />
        </CollectionProvider>
      </ToastProvider>,
    );
    expect(screen.getByText('確認牌組後按「準備好了」。')).toBeInTheDocument();
    expect(screen.getByText('12 張，符合組牌規則')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '準備好了' }));
    expect(act).toHaveBeenLastCalledWith({ type: 'ready', ready: true });
  });

  it('雙方都看得到對方的牌組張數和是否符合規則', () => {
    renderLobby(
      room({
        players: [
          seat('阿哲'),
          seat('小美', { deck: { total: 58, ok: false }, ready: true, uploaded: true }),
        ],
      }),
    );
    const theirs = screen.getByRole('region', { name: '小美' });
    expect(within(theirs).getByText('58 張，不符合組牌規則')).toBeInTheDocument();
    expect(within(theirs).getByText('準備好了')).toBeInTheDocument();
  });

  it('按了準備好了之後顯示卡圖上傳進度', () => {
    renderLobby(
      room({
        players: [seat('阿哲', { deck: { total: 12, ok: true }, ready: true }), seat('小美')],
        upload: { total: 5, missing: ['a'.repeat(64), 'b'.repeat(64)] },
      }),
    );
    expect(screen.getByText('正在上傳卡圖 3／5')).toBeInTheDocument();
    expect(
      screen.getByText('卡圖先存在房間裡，對手要等看得到那張牌時才拿得到。'),
    ).toBeInTheDocument();
    const bar = screen.getByRole('progressbar', { name: '卡圖上傳進度' });
    expect(bar).toHaveAttribute('aria-valuenow', '3');
    expect(bar).toHaveAttribute('aria-valuemax', '5');
    const mine = screen.getByRole('region', { name: '阿哲' });
    expect(within(mine).getByText('上傳卡圖中')).toBeInTheDocument();
  });

  it('上傳停下來時說明原因，可以再試一次', async () => {
    const user = userEvent.setup();
    const { onRetryUpload } = renderLobby(
      room({
        players: [seat('阿哲', { deck: { total: 12, ok: true }, ready: true }), seat('小美')],
        upload: { total: 5, missing: ['a'.repeat(64)] },
      }),
      uniqueDbName(),
      'too-large',
    );
    expect(screen.getByText('卡圖沒有傳完')).toBeInTheDocument();
    expect(screen.getByText('卡圖太大，房間存不下。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '再試一次' }));
    expect(onRetryUpload).toHaveBeenCalled();
  });

  it('自己傳完了、對手還在傳，就等對手', () => {
    const deck = { total: 12, ok: true };
    renderLobby(
      room({
        players: [
          seat('阿哲', { deck, ready: true, uploaded: true }),
          seat('小美', { deck, ready: true }),
        ],
        upload: { total: 5, missing: [] },
      }),
    );
    expect(screen.getByText('等待小美上傳卡圖。')).toBeInTheDocument();
    const theirs = screen.getByRole('region', { name: '小美' });
    expect(within(theirs).getByText('上傳卡圖中')).toBeInTheDocument();
  });

  it('猜硬幣：只有加入的一方看得到正反面按鈕', async () => {
    const user = userEvent.setup();
    const { act } = renderLobby(room({ phase: 'toss', you: 1 }));
    await user.click(screen.getByRole('button', { name: '猜正面' }));
    expect(act).toHaveBeenCalledWith({ type: 'callCoin', call: 'heads' });
  });

  it('猜硬幣：房主只看到等待', () => {
    renderLobby(room({ phase: 'toss', you: 0 }));
    expect(screen.getByText('等待小美猜硬幣。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '猜正面' })).not.toBeInTheDocument();
  });

  it('猜中的一方選先攻或後攻，畫面寫出猜硬幣的結果', async () => {
    const user = userEvent.setup();
    const { act } = renderLobby(
      room({
        phase: 'choose',
        you: 1,
        toss: { caller: 1, call: 'tails', result: 'tails', winner: 1, first: null },
      }),
    );
    expect(screen.getByText('你猜反面，硬幣是反面。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '後攻' }));
    expect(act).toHaveBeenCalledWith({ type: 'chooseFirst', first: false });
  });

  it('猜錯的一方等對手選', () => {
    renderLobby(
      room({
        phase: 'choose',
        you: 1,
        toss: { caller: 1, call: 'heads', result: 'tails', winner: 0, first: null },
      }),
    );
    expect(screen.getByText('等待阿哲選先攻或後攻。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '先攻' })).not.toBeInTheDocument();
  });
});
