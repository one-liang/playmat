import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ToastProvider } from '../ui/Toast';
import { CollectionPage } from './CollectionPage';
import { CollectionProvider } from './CollectionProvider';
import { CollectionStore } from './store';
import { fakeProcessor, imageFile, uniqueDbName } from './test-utils';

function renderPage(dbName = uniqueDbName(), delays: Record<string, number> = {}) {
  const processor = fakeProcessor(delays);
  const utils = render(
    <ToastProvider>
      <CollectionProvider
        openStore={() => CollectionStore.open(dbName)}
        createProcessor={() => processor}
      >
        <CollectionPage />
      </CollectionProvider>
    </ToastProvider>,
  );
  const fileInput = () => screen.getByTestId('import-files') as HTMLInputElement;
  return { ...utils, dbName, processor, fileInput };
}

const tile = (name: string) => screen.findByRole('button', { name: `${name}，查看卡片` });

describe('收藏頁', () => {
  it('空收藏顯示第一次使用的說明和匯入按鈕', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: '收藏還是空的' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '匯入卡圖' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '匯入資料夾' })).toBeInTheDocument();
  });

  it('匯入圖檔後出現卡片，卡名是檔名；重複的卡圖略過並提示', async () => {
    const user = userEvent.setup();
    const { fileInput } = renderPage();
    await screen.findByRole('heading', { name: '收藏還是空的' });

    await user.upload(fileInput(), [
      imageFile('火焰.png'),
      imageFile('流水.jpg', '流水', 'image/jpeg'),
    ]);
    expect(await tile('火焰')).toBeInTheDocument();
    expect(await tile('流水')).toBeInTheDocument();
    expect(await screen.findByText('匯入了 2 張卡片')).toBeInTheDocument();
    expect(screen.getByText('2 張卡片')).toBeInTheDocument();

    await user.upload(fileInput(), [
      imageFile('火焰的副本.png', '火焰.png'),
      imageFile('綠葉.webp'),
    ]);
    expect(await tile('綠葉')).toBeInTheDocument();
    expect(
      await screen.findByText('匯入了 1 張卡片，略過 1 張已經在收藏裡的卡圖'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '火焰的副本，查看卡片' })).not.toBeInTheDocument();
  });

  it('並行壓縮時，畫面上的順序仍然照檔名', async () => {
    const user = userEvent.setup();
    const { fileInput } = renderPage(uniqueDbName(), { '1.png': 60, '2.png': 30 });
    await screen.findByRole('heading', { name: '收藏還是空的' });
    await user.upload(fileInput(), [imageFile('3.png'), imageFile('1.png'), imageFile('2.png')]);
    await tile('1');
    await screen.findByText('匯入了 3 張卡片');
    const names = screen
      .getAllByRole('button', { name: /，查看卡片$/ })
      .map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['1，查看卡片', '2，查看卡片', '3，查看卡片']);
  });

  it('打開卡片改卡名、加標籤，重新整理後還在', async () => {
    const user = userEvent.setup();
    const { fileInput, dbName, unmount } = renderPage();
    await screen.findByRole('heading', { name: '收藏還是空的' });
    await user.upload(fileInput(), [imageFile('火焰.png')]);
    await user.click(await tile('火焰'));

    const dialog = await screen.findByRole('dialog', { name: '火焰' });
    expect(within(dialog).getByRole('img', { name: '火焰的卡圖' })).toBeInTheDocument();
    const name = within(dialog).getByLabelText('卡名');
    await user.clear(name);
    await user.type(name, 'Fire Dragon{Enter}');
    await user.type(within(dialog).getByLabelText('標籤'), '主力{Enter}火,');
    expect(await screen.findByRole('dialog', { name: 'Fire Dragon' })).toBeInTheDocument();
    expect(within(dialog).getByText('主力')).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByText('已儲存')).toBeInTheDocument());

    await user.click(within(dialog).getByRole('button', { name: '關閉' }));
    expect(await tile('Fire Dragon')).toHaveTextContent('主力、火');

    unmount();
    renderPage(dbName);
    expect(await tile('Fire Dragon')).toBeInTheDocument();
  });

  it('卡名清空時改回原本的卡名', async () => {
    const user = userEvent.setup();
    const { fileInput } = renderPage();
    await screen.findByRole('heading', { name: '收藏還是空的' });
    await user.upload(fileInput(), [imageFile('火焰.png')]);
    await user.click(await tile('火焰'));
    const name = screen.getByLabelText('卡名');
    await user.clear(name);
    await user.tab();
    expect(name).toHaveValue('火焰');
    expect(screen.getByText('卡名不能空白，已改回原本的卡名')).toBeInTheDocument();
  });

  it('依關鍵字和標籤篩選', async () => {
    const user = userEvent.setup();
    const { fileInput, dbName } = renderPage();
    await screen.findByRole('heading', { name: '收藏還是空的' });
    await user.upload(fileInput(), [
      imageFile('火焰龍.png'),
      imageFile('流水.png'),
      imageFile('Fire Starter.png'),
    ]);
    await tile('Fire Starter');

    // 直接在資料庫加標籤，模擬之前編輯過
    const store = await CollectionStore.open(dbName);
    const cards = await store.listCards();
    store.close();
    expect(cards).toHaveLength(3);

    await user.type(screen.getByRole('searchbox', { name: '搜尋收藏' }), 'fire');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '流水，查看卡片' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: '火焰龍，查看卡片' })).not.toBeInTheDocument();
    expect(screen.getByText('符合 1 張')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '清除篩選' }));
    expect(await tile('流水')).toBeInTheDocument();

    await user.click(await tile('流水'));
    await user.type(screen.getByLabelText('標籤'), '水{Enter}');
    await user.click(screen.getByRole('button', { name: '關閉' }));
    const group = await screen.findByRole('group', { name: '依標籤篩選' });
    await user.click(within(group).getByRole('button', { name: /水/ }));
    expect(within(group).getByRole('button', { name: /水/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '火焰龍，查看卡片' })).not.toBeInTheDocument(),
    );
    expect(await tile('流水')).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: '搜尋收藏' }), '火');
    expect(await screen.findByRole('heading', { name: '找不到符合的卡片' })).toBeInTheDocument();
  });
});
