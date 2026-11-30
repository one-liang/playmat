import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { CollectionStore } from '../collection/store';
import { fakeProcessor, imageFile, uniqueDbName } from '../collection/test-utils';
import { DEMO_CARDS } from './demo-cards';

// jsdom 沒有 canvas，卡圖換成內容是檔名的假圖檔
vi.mock('./demo-cards', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./demo-cards')>();
  return {
    ...actual,
    renderDemoCards: async () => actual.DEMO_CARDS.map((c) => imageFile(c.file)),
  };
});

afterEach(() => {
  window.location.hash = '';
});

// 載入要畫卡圖、壓縮、寫進資料庫，整套測試一起跑時比較慢
const SLOW = { timeout: 5000 };

function renderApp(hash: string) {
  window.location.hash = hash;
  const dbName = uniqueDbName();
  render(
    <App
      collection={{
        openStore: () => CollectionStore.open(dbName),
        createProcessor: () => fakeProcessor(),
      }}
    />,
  );
  return { dbName };
}

function go(hash: string) {
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

describe('示範卡片', () => {
  it('12 張卡名都不一樣，檔名照順序排', () => {
    expect(new Set(DEMO_CARDS.map((c) => c.name)).size).toBe(12);
    expect(DEMO_CARDS.map((c) => c.file)).toEqual(
      [...DEMO_CARDS.map((c) => c.file)].sort((a, b) => a.localeCompare(b)),
    );
    expect(DEMO_CARDS[0]!.name).toBe('紅色圓形');
  });

  it('空收藏可以載入示範卡片：卡名、標籤、備註都補好，並組一副示範牌組', async () => {
    const user = userEvent.setup();
    const { dbName } = renderApp('#/collection');
    const load = await screen.findByRole('button', { name: '載入示範卡片' });
    await user.click(load);

    expect(
      await screen.findByText('已載入 12 張示範卡片和一副示範牌組，可以到單人牌桌試玩', {}, SLOW),
    ).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '紅色圓形，查看卡片' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '綠色菱形，查看卡片' })).toBeInTheDocument();
    expect(screen.getByText('12 張卡片')).toBeInTheDocument();
    // 空狀態消失後，焦點留在頁面標題，不會掉回頁首
    expect(screen.getByRole('heading', { level: 1, name: '收藏' })).toHaveFocus();

    const store = await CollectionStore.open(dbName);
    const [cards, decks] = await Promise.all([store.listCards(), store.listDecks()]);
    store.close();
    expect(cards.every((c) => c.tags.join() === '示範' && c.note.includes('示範'))).toBe(true);
    expect(decks).toHaveLength(1);
    expect(decks[0]).toMatchObject({ name: '示範牌組', profileId: 'basic' });
    expect(decks[0]!.cards).toHaveLength(12);
    expect(decks[0]!.cards.every((c) => c.count === 2)).toBe(true);
  });

  it('單人牌桌沒有牌組也沒有卡片時，載入示範卡片後就能直接開始', async () => {
    const user = userEvent.setup();
    renderApp('#/play');
    await user.click(await screen.findByRole('button', { name: '載入示範卡片' }));

    const start = await screen.findByRole('button', { name: '開始' }, SLOW);
    expect(start).toBeInTheDocument();
    const seats = screen.getAllByRole('group');
    for (const seat of seats.filter((g) => g.tagName === 'FIELDSET')) {
      expect(within(seat).getByRole('combobox', { name: '牌組' })).toHaveDisplayValue(
        '示範牌組（24 張）',
      );
    }
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: '單人牌桌' })).toHaveFocus(),
    );
  });

  it('牌組頁在收藏是空的時候也提供載入示範卡片', async () => {
    const user = userEvent.setup();
    renderApp('#/decks');
    await user.click(await screen.findByRole('button', { name: '載入示範卡片' }));
    expect(await screen.findByRole('link', { name: /示範牌組/ }, SLOW)).toBeInTheDocument();
    go('#/collection');
    expect(await screen.findByRole('button', { name: '紅色圓形，查看卡片' })).toBeInTheDocument();
  });
});
