import {
  apply,
  projectFor,
  seededRng,
  type PlayerInput,
  type RoomAction,
  type RoomView,
  type SeatView,
  type TableState,
} from '@playmat/table-core';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CollectionProvider } from '../collection/CollectionProvider';
import { CollectionStore } from '../collection/store';
import { fakeProcessor, uniqueDbName } from '../collection/test-utils';
import { BASIC_PROFILE } from '../profiles/builtin';
import { startSolo } from '../table/solo';
import { ToastProvider } from '../ui/Toast';
import type { RoomConnection } from './connection';
import { OnlineTable } from './OnlineTable';

const player = (name: string): PlayerInput => ({
  name,
  back: null,
  cards: [{ cardId: `${name}-card`, name: `${name}的牌`, count: 12 }],
});

function startTable(): TableState {
  const result = startSolo(
    { profile: BASIC_PROFILE, players: [player('阿哲'), player('小美')], first: 0 },
    seededRng(3),
  );
  if (!result.ok) throw new Error('開局失敗');
  return result.state;
}

const seat = (name: string, patch: Partial<SeatView> = {}): SeatView => ({
  name,
  connected: true,
  forfeitAt: null,
  deck: { total: 12, ok: true },
  ready: false,
  uploaded: true,
  rematch: false,
  ...patch,
});

function renderTable(state: TableState, patch: Partial<RoomView> = {}) {
  const room: RoomView = {
    code: 'ABC234',
    profile: BASIC_PROFILE,
    phase: state.result ? 'ended' : 'playing',
    you: 0,
    players: [seat('阿哲'), seat('小美')],
    score: [0, 0],
    game: 1,
    toss: null,
    upload: null,
    now: Date.now(),
    ...patch,
  };
  const act = vi.fn((action: RoomAction) => {
    void action;
    return Promise.resolve(null);
  });
  const dbName = uniqueDbName();
  render(
    <ToastProvider>
      <CollectionProvider
        openStore={() => CollectionStore.open(dbName)}
        createProcessor={() => fakeProcessor()}
      >
        <OnlineTable
          room={room}
          view={projectFor(state, room.you)}
          clockOffset={0}
          connection={{ act } as unknown as RoomConnection}
        />
      </CollectionProvider>
    </ToastProvider>,
  );
  return { act };
}

describe('連線對戰的牌桌', () => {
  it('操作送到伺服器，選單裡只能替自己認輸或宣告獲勝', async () => {
    const user = userEvent.setup();
    const { act } = renderTable(startTable());
    expect(screen.getByText('房間 ABC234，第 1 局')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: '結束回合' })[0]!);
    expect(act).toHaveBeenCalledWith({ type: 'op', op: { type: 'endTurn' } });

    await user.click(screen.getByRole('button', { name: '選單' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /^認輸/ })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: /宣告獲勝/ })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: /小美認輸/ })).not.toBeInTheDocument();
  });

  it('對手的回合不能替對手結束回合', () => {
    const state = startTable();
    const next = apply(state, 0, { type: 'endTurn' }, seededRng(1));
    if (!next.ok) throw new Error('結束回合失敗');
    renderTable(next.state);
    for (const button of screen.getAllByRole('button', { name: '結束回合' })) {
      expect(button).toBeDisabled();
    }
  });

  it('對手斷線時顯示棄權倒數', () => {
    renderTable(startTable(), {
      players: [seat('阿哲'), seat('小美', { connected: false, forfeitAt: Date.now() + 120_000 })],
    });
    expect(
      screen.getByText(/小美斷線了，(2 分 00|1 分 59) 秒內沒回來就算棄權。/),
    ).toBeInTheDocument();
  });

  it('對局結束後顯示比分，按再來一局', async () => {
    const user = userEvent.setup();
    const done = apply(startTable(), 1, { type: 'concede' }, seededRng(1));
    if (!done.ok) throw new Error('認輸失敗');
    const { act } = renderTable(done.state, {
      score: [1, 0],
      players: [seat('阿哲'), seat('小美', { rematch: true })],
    });
    const dialog = screen.getByRole('dialog', { name: '阿哲獲勝' });
    expect(within(dialog).getByText('比分：阿哲 1，小美 0')).toBeInTheDocument();
    expect(within(dialog).getByText('小美想再來一局。')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '再來一局' }));
    expect(act).toHaveBeenCalledWith({ type: 'rematch' });
  });
});
