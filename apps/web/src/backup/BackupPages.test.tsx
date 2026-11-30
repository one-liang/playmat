import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CollectionPage } from '../collection/CollectionPage';
import { CollectionProvider } from '../collection/CollectionProvider';
import { importFiles } from '../collection/import';
import { CollectionStore } from '../collection/store';
import { fakeProcessor, imageFile, uniqueDbName } from '../collection/test-utils';
import { DeckEditorPage } from '../decks/DeckEditorPage';
import { DeckListPage } from '../decks/DeckListPage';
import { BASIC_PROFILE } from '../profiles/builtin';
import { ToastProvider } from '../ui/Toast';

const DAY = 24 * 60 * 60 * 1000;

function renderWith(dbName: string, page: ReactNode) {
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

/** 資料庫裡放兩張卡片和一副牌組；time 是它們建立和修改的時間。 */
async function seed(time = Date.now()) {
  const dbName = uniqueDbName();
  const store = await CollectionStore.open(dbName);
  await importFiles([imageFile('火焰.png'), imageFile('流水.png')], {
    store,
    processor: fakeProcessor(),
  });
  const cards = await store.listCards();
  const deck = {
    id: crypto.randomUUID(),
    name: '紅藍',
    profileId: BASIC_PROFILE.id,
    back: null,
    cards: cards.map((c) => ({ cardId: c.id, count: 2 })),
    createdAt: time,
    updatedAt: time,
  };
  // 原樣寫入，讓建立和修改時間都是 time
  await store.applyImport({
    cards: cards.map((c) => ({ ...c, createdAt: time, updatedAt: time })),
    decks: [deck],
    profiles: [],
    images: [],
  });
  store.close();
  return { dbName, deckId: deck.id };
}

/** 攔下下載：回傳下載過的檔名和內容。 */
function captureDownloads() {
  const files: { name: string; blob: Blob }[] = [];
  let pending: Blob | null = null;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    pending = blob as Blob;
    return 'blob:backup';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, blob: pending! });
  });
  return files;
}

const asFile = ({ name, blob }: { name: string; blob: Blob }) => new File([blob], name);

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('收藏檔', () => {
  it('匯出收藏檔後，在另一個瀏覽器的空收藏還原出一樣的卡片和牌組', async () => {
    const user = userEvent.setup();
    const downloads = captureDownloads();
    const { dbName } = await seed();
    const { unmount } = renderWith(dbName, <CollectionPage />);

    expect(await screen.findByText('還沒有備份過')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '備份' }));
    await user.click(screen.getByRole('menuitem', { name: '匯出收藏檔' }));
    expect(
      await screen.findByText('已匯出收藏檔：2 張卡片、1 副牌組、0 份設定檔'),
    ).toBeInTheDocument();
    expect(screen.getByText('今天備份過')).toBeInTheDocument();
    expect(downloads).toHaveLength(1);
    expect(downloads[0]!.name).toMatch(/^playmat 收藏檔 \d{4}-\d{2}-\d{2}\.playmat$/);
    unmount();

    // 另一個瀏覽器：空的收藏，從收藏檔還原
    const other = uniqueDbName();
    renderWith(other, <CollectionPage />);
    await screen.findByRole('heading', { name: '收藏還是空的' });
    await user.upload(screen.getByTestId('restore-collection'), asFile(downloads[0]!));
    expect(
      await screen.findByText('收藏檔匯入完成：新增 2 張卡片、1 副牌組、0 份設定檔'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '火焰，查看卡片' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '流水，查看卡片' })).toBeInTheDocument();

    const [a, b] = await Promise.all([CollectionStore.open(dbName), CollectionStore.open(other)]);
    const strip = ({ imageIds, ...rest }: Awaited<ReturnType<CollectionStore['snapshot']>>) => ({
      ...rest,
      imageIds: [...imageIds].sort(),
    });
    expect(strip(await b.snapshot())).toEqual(strip(await a.snapshot()));
    a.close();
    b.close();
  });

  it('放錯檔案時說明原因，收藏不變', async () => {
    const user = userEvent.setup();
    const { dbName } = await seed();
    renderWith(dbName, <CollectionPage />);
    await screen.findByText('還沒有備份過');
    await user.click(screen.getByRole('button', { name: '備份' }));
    await user.click(screen.getByRole('menuitem', { name: '匯入收藏檔' }));
    await user.upload(
      screen.getByTestId('import-collection'),
      new File(['{}'], '收藏.playmat', { type: '' }),
    );
    expect(await screen.findByText('這不是 playmat 的收藏檔或牌組檔')).toBeInTheDocument();
    expect(screen.getByText('2 張卡片')).toBeInTheDocument();
  });

  it('改過收藏又兩週沒備份時提醒；匯出或稍後再提醒就收起來', async () => {
    const user = userEvent.setup();
    captureDownloads();
    const { dbName } = await seed(Date.now() - 20 * DAY);
    const { unmount } = renderWith(dbName, <CollectionPage />);

    const reminder = await screen.findByRole('region', { name: '該備份收藏了' });
    expect(within(reminder).getByText(/收藏還沒有備份過。/)).toBeInTheDocument();
    await user.click(within(reminder).getByRole('button', { name: '匯出收藏檔' }));
    await screen.findByText('今天備份過');
    expect(screen.queryByRole('region', { name: '該備份收藏了' })).not.toBeInTheDocument();
    unmount();

    // 上次備份是 30 天前，之後又改過
    window.localStorage.setItem('playmat:last-backup', String(Date.now() - 30 * DAY));
    const later = renderWith(dbName, <CollectionPage />);
    const again = await screen.findByRole('region', { name: '該備份收藏了' });
    expect(within(again).getByText(/距離上次備份已經 30 天/)).toBeInTheDocument();
    expect(screen.getByText('上次備份是 30 天前')).toBeInTheDocument();
    await user.click(within(again).getByRole('button', { name: '7 天後再提醒' }));
    expect(screen.queryByRole('region', { name: '該備份收藏了' })).not.toBeInTheDocument();
    later.unmount();

    // 重新整理後也不會馬上又出現
    renderWith(dbName, <DeckListPage />);
    await screen.findByRole('link', { name: '紅藍，編輯牌組' });
    expect(screen.queryByRole('region', { name: '該備份收藏了' })).not.toBeInTheDocument();
  });
});

describe('牌組檔', () => {
  it('從組牌器匯出牌組檔，在別的收藏匯入成一副新的牌組', async () => {
    const user = userEvent.setup();
    const downloads = captureDownloads();
    const { dbName, deckId } = await seed();
    const { unmount } = renderWith(dbName, <DeckEditorPage deckId={deckId} />);
    await user.click(await screen.findByRole('button', { name: '匯出牌組檔' }));
    expect(await screen.findByText('已匯出牌組檔「紅藍」')).toBeInTheDocument();
    expect(downloads[0]!.name).toBe('紅藍.playmat');
    unmount();

    renderWith(uniqueDbName(), <DeckListPage />);
    await screen.findByRole('heading', { name: '還沒有牌組' });
    await user.upload(screen.getByTestId('import-deck'), asFile(downloads[0]!));
    expect(await screen.findByText('已匯入牌組「紅藍」，新增 2 張卡片')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: '紅藍，編輯牌組' })).toBeInTheDocument();
    expect(screen.getByText('4 張')).toBeInTheDocument();
  });

  it('把收藏檔放到牌組頁時，告訴使用者該去哪裡匯入', async () => {
    const user = userEvent.setup();
    const downloads = captureDownloads();
    const { dbName } = await seed();
    const { unmount } = renderWith(dbName, <CollectionPage />);
    await screen.findByText('還沒有備份過');
    await user.click(screen.getByRole('button', { name: '備份' }));
    await user.click(screen.getByRole('menuitem', { name: '匯出收藏檔' }));
    await screen.findByText('今天備份過');
    unmount();

    renderWith(dbName, <DeckListPage />);
    await screen.findByRole('link', { name: '紅藍，編輯牌組' });
    await user.upload(screen.getByTestId('import-deck'), asFile(downloads[0]!));
    expect(await screen.findByText('這是收藏檔，請到收藏頁按「匯入收藏檔」')).toBeInTheDocument();
  });
});
