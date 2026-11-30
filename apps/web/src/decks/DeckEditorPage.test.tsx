import type { TableProfile } from '@playmat/table-core';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CollectionProvider } from '../collection/CollectionProvider';
import { importFiles } from '../collection/import';
import { CollectionStore } from '../collection/store';
import { fakeProcessor, imageFile, uniqueDbName } from '../collection/test-utils';
import { BASIC_PROFILE } from '../profiles/builtin';
import { ToastProvider } from '../ui/Toast';
import { DeckEditorPage } from './DeckEditorPage';
import { DeckListPage } from './DeckListPage';

const ruled: TableProfile = {
  ...BASIC_PROFILE,
  id: 'ruled',
  name: '有規則',
  deckRules: { size: 6, copyLimit: 2, exemptTags: ['基本'] },
};
const profiles = [BASIC_PROFILE, ruled];

/** 先在資料庫放好卡片和一副空牌組。 */
async function seed() {
  const dbName = uniqueDbName();
  const store = await CollectionStore.open(dbName);
  await importFiles([imageFile('火焰.png'), imageFile('流水.png'), imageFile('基本火.png')], {
    store,
    processor: fakeProcessor(),
  });
  const cards = await store.listCards();
  const basic = cards.find((c) => c.name === '基本火')!;
  await store.updateCard(basic.id, { tags: ['基本'] });
  const deck = await store.putDeck({
    id: crypto.randomUUID(),
    name: '火焰牌組',
    profileId: 'ruled',
    back: null,
    cards: [],
    createdAt: Date.now(),
    updatedAt: 0,
  });
  store.close();
  return { dbName, deckId: deck.id };
}

function renderWith(dbName: string, page: React.ReactNode) {
  return render(
    <ToastProvider>
      <CollectionProvider
        openStore={() => CollectionStore.open(dbName)}
        createProcessor={() => fakeProcessor()}
      >
        {page}
      </CollectionProvider>
    </ToastProvider>,
  );
}

const panel = () => screen.getByRole('complementary', { name: '牌組內容' });

describe('組牌器', () => {
  it('點卡片加進牌組，用加減調整張數，重新整理後還在', async () => {
    const user = userEvent.setup();
    const { dbName, deckId } = await seed();
    const { unmount } = renderWith(dbName, <DeckEditorPage deckId={deckId} profiles={profiles} />);

    const addFire = await screen.findByRole('button', { name: '加一張「火焰」' });
    await user.click(addFire);
    await user.click(addFire);
    await user.click(screen.getByRole('button', { name: '加一張「流水」' }));
    expect(within(panel()).getByLabelText('火焰：2 張')).toBeInTheDocument();
    expect(within(panel()).getByLabelText('流水：1 張')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '火焰牌組' })).toBeInTheDocument();
    expect(screen.getAllByText('3 張').length).toBeGreaterThan(0);

    await user.click(within(panel()).getByRole('button', { name: '拿掉一張「流水」' }));
    expect(within(panel()).queryByText('流水')).not.toBeInTheDocument();
    await user.click(within(panel()).getByRole('button', { name: '加一張「火焰」' }));
    expect(within(panel()).getByLabelText('火焰：3 張')).toBeInTheDocument();

    await waitFor(async () => {
      const store = await CollectionStore.open(dbName);
      const [deck] = await store.listDecks();
      store.close();
      expect(deck?.cards.map((c) => c.count)).toEqual([3]);
    });
    unmount();
    renderWith(dbName, <DeckEditorPage deckId={deckId} profiles={profiles} />);
    expect(
      await within(await screen.findByRole('complementary')).findByLabelText('火焰：3 張'),
    ).toBeInTheDocument();
  });

  it('加減卡片後朗讀新的張數', async () => {
    const user = userEvent.setup();
    const { dbName, deckId } = await seed();
    renderWith(dbName, <DeckEditorPage deckId={deckId} profiles={profiles} />);
    const status = () => screen.getByText(/：\d+ 張$/, { selector: '[role="status"]' });

    const addFire = await screen.findByRole('button', { name: '加一張「火焰」' });
    await user.click(addFire);
    expect(status()).toHaveTextContent('火焰：1 張');
    await user.click(addFire);
    expect(status()).toHaveTextContent('火焰：2 張');
    await user.click(within(panel()).getByRole('button', { name: '拿掉一張「火焰」' }));
    expect(status()).toHaveTextContent('火焰：1 張');
  });

  it('依選定的設定檔即時提醒組牌規則，不符合也照樣存檔', async () => {
    const user = userEvent.setup();
    const { dbName, deckId } = await seed();
    renderWith(dbName, <DeckEditorPage deckId={deckId} profiles={profiles} />);

    expect(await screen.findByText('總張數 0／6，還差 6 張')).toBeInTheDocument();
    expect(screen.getByText('1 項不符合')).toBeInTheDocument();
    expect(screen.getByText('不符合也可以存檔，只是提醒。')).toBeInTheDocument();

    const addFire = screen.getByRole('button', { name: '加一張「火焰」' });
    for (let i = 0; i < 3; i++) await user.click(addFire);
    expect(screen.getByText('同名上限 2 張，超過的有：')).toBeInTheDocument();
    expect(screen.getByText('火焰 3 張')).toBeInTheDocument();
    expect(screen.getByText('2 項不符合')).toBeInTheDocument();

    const addBasic = screen.getByRole('button', { name: '加一張「基本火」' });
    for (let i = 0; i < 4; i++) await user.click(addBasic);
    expect(screen.getByText('總張數 7／6，多了 1 張')).toBeInTheDocument();
    expect(screen.getByText('目前不受限的卡片：基本火 4 張')).toBeInTheDocument();

    await user.click(within(panel()).getByRole('button', { name: '拿掉一張「火焰」' }));
    expect(screen.getByText('總張數 6／6')).toBeInTheDocument();
    expect(screen.getByText('同名卡片都在 2 張以內')).toBeInTheDocument();
    expect(screen.getByText('符合組牌規則')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('牌桌設定檔'), '基本');
    expect(await screen.findByText('這份設定檔沒有組牌規則，不檢查張數。')).toBeInTheDocument();
    expect(screen.queryByText('不符合也可以存檔，只是提醒。')).not.toBeInTheDocument();
  });

  it('換成自訂牌背，再改回內建牌背', async () => {
    const user = userEvent.setup();
    const { dbName, deckId } = await seed();
    renderWith(dbName, <DeckEditorPage deckId={deckId} profiles={profiles} />);
    expect(await screen.findByRole('img', { name: '內建牌背' })).toBeInTheDocument();

    await user.upload(screen.getByTestId('deck-back'), imageFile('我的牌背.png'));
    expect(await screen.findByRole('img', { name: '火焰牌組的牌背' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '用內建牌背' }));
    expect(await screen.findByRole('img', { name: '內建牌背' })).toBeInTheDocument();
  });

  it('改牌組名稱，刪除牌組後回到列表', async () => {
    const user = userEvent.setup();
    const { dbName, deckId } = await seed();
    renderWith(dbName, <DeckEditorPage deckId={deckId} profiles={profiles} />);
    const name = await screen.findByLabelText('牌組名稱');
    await user.clear(name);
    await user.type(name, '練習用{Enter}');
    expect(await screen.findByRole('heading', { level: 1, name: '練習用' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '刪除牌組' }));
    expect(screen.getByText('確定要刪除「練習用」嗎？卡片會留在收藏裡。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '刪除' }));
    await waitFor(() => expect(window.location.hash).toBe('#/decks'));
    expect(await screen.findByText('已刪除「練習用」')).toBeInTheDocument();
    window.location.hash = '';
  });
});

describe('牌組列表', () => {
  it('新增牌組會用不重複的名稱，並打開編輯頁', async () => {
    const user = userEvent.setup();
    const { dbName } = await seed();
    renderWith(dbName, <DeckListPage profiles={profiles} />);
    expect(await screen.findByRole('link', { name: '火焰牌組，編輯牌組' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '新增牌組' }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/decks\/[\w-]+$/));
    expect(await screen.findByRole('link', { name: '新牌組，編輯牌組' })).toBeInTheDocument();
    expect(screen.getByText('2 副牌組')).toBeInTheDocument();
    window.location.hash = '';
  });

  it('沒有牌組也沒有卡片時，引導先去匯入卡圖', async () => {
    const dbName = uniqueDbName();
    renderWith(dbName, <DeckListPage profiles={profiles} />);
    expect(await screen.findByRole('heading', { name: '還沒有牌組' })).toBeInTheDocument();
    expect(screen.getByText('收藏裡還沒有卡片，先去匯入卡圖。')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '前往收藏' })).toHaveAttribute('href', '#/collection');
  });
});
