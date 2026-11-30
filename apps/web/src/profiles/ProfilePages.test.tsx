import type { TableProfile } from '@playmat/table-core';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CollectionProvider } from '../collection/CollectionProvider';
import { importFiles } from '../collection/import';
import { CollectionStore } from '../collection/store';
import { fakeProcessor, imageFile, uniqueDbName } from '../collection/test-utils';
import { HomePage } from '../room/HomePage';
import { SoloPage } from '../table/SoloPage';
import { ToastProvider } from '../ui/Toast';
import { BASIC_PROFILE } from './builtin';
import { profileFile, readProfileFile } from './editing';
import { ProfileEditorPage } from './ProfileEditorPage';
import { ProfileListPage } from './ProfileListPage';

/** 基本版面的自由區縮窄，右邊多一個 2 格的格位區。 */
const withRow: Pick<TableProfile, 'layout'> = {
  layout: {
    ...BASIC_PROFILE.layout,
    zones: [
      ...BASIC_PROFILE.layout.zones.map((z) =>
        z.id === 'field' ? { ...z, rect: { x: 0, y: 0, w: 8, h: 4 } } : z,
      ),
      {
        id: 'row',
        kind: 'slots',
        name: '格位區',
        face: 'both',
        slots: 2,
        rect: { x: 8, y: 0, w: 2, h: 2 },
      },
    ],
  },
};

/** 資料庫裡先放一份自訂設定檔；cards 為 true 時也放兩副 12 張的牌組。 */
async function seed(custom: Partial<TableProfile> = {}, { cards = false } = {}) {
  const dbName = uniqueDbName();
  const store = await CollectionStore.open(dbName);
  const profile = await store.putProfile({
    ...BASIC_PROFILE,
    name: '自訂',
    ...custom,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    updatedAt: 0,
  });
  if (cards) {
    await importFiles([imageFile('火焰.png'), imageFile('流水.png')], {
      store,
      processor: fakeProcessor(),
    });
    for (const card of await store.listCards()) {
      await store.putDeck({
        id: crypto.randomUUID(),
        name: `${card.name}牌組`,
        profileId: profile.id,
        back: null,
        cards: [{ cardId: card.id, count: 12 }],
        createdAt: Date.now(),
        updatedAt: 0,
      });
    }
  }
  store.close();
  return { dbName, profileId: profile.id };
}

async function stored(dbName: string) {
  const store = await CollectionStore.open(dbName);
  const [profiles, decks] = await Promise.all([store.listProfiles(), store.listDecks()]);
  store.close();
  return { profiles, decks };
}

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

async function openEditor(custom: Partial<TableProfile> = {}) {
  const seeded = await seed(custom);
  renderWith(seeded.dbName, <ProfileEditorPage profileId={seeded.profileId} />);
  await screen.findByRole('heading', { level: 1 });
  return seeded;
}

const zone = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}，`) });
const panel = () => screen.getByRole('complementary', { name: '設定檔' });

beforeEach(() => {
  window.location.hash = '';
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('設定檔列表', () => {
  it('列出內建設定檔；新增設定檔後前往編輯', async () => {
    const user = userEvent.setup();
    const dbName = uniqueDbName();
    renderWith(dbName, <ProfileListPage />);
    expect(screen.getByText('基本')).toBeInTheDocument();
    expect(screen.getByText('內建')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: '新增設定檔' }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/profiles\/[\w-]+$/));
    const { profiles } = await stored(dbName);
    expect(profiles.map((p) => p.name)).toEqual(['新設定檔']);
    expect(window.location.hash).toBe(`#/profiles/${profiles[0]!.id}`);
  });

  it('複製內建設定檔', async () => {
    const user = userEvent.setup();
    const dbName = uniqueDbName();
    renderWith(dbName, <ProfileListPage />);
    await user.click(await screen.findByRole('button', { name: '複製「基本」' }));
    expect(await screen.findByText('已複製成「基本 副本」')).toBeInTheDocument();
    const { profiles } = await stored(dbName);
    expect(profiles[0]).toMatchObject({ name: '基本 副本', layout: BASIC_PROFILE.layout });
  });

  it('匯入設定檔檔案；不是設定檔時說明原因', async () => {
    const user = userEvent.setup();
    const { dbName } = await seed();
    renderWith(dbName, <ProfileListPage />);
    const input = screen.getByTestId('import-profile');
    await screen.findByRole('link', { name: '自訂，編輯設定檔' });

    const text = profileFile({ ...BASIC_PROFILE, name: '朋友的版面', deckRules: { size: 40 } });
    await user.upload(input, new File([text], '朋友的版面.json', { type: 'application/json' }));
    expect(await screen.findByText('已匯入「朋友的版面」')).toBeInTheDocument();
    const { profiles } = await stored(dbName);
    expect(profiles.map((p) => p.name)).toEqual(['自訂', '朋友的版面']);
    expect(profiles[1]!.deckRules).toEqual({ size: 40 });

    await user.upload(input, new File(['{}'], '其他.json', { type: 'application/json' }));
    expect(await screen.findByText('這個檔案不是牌桌設定檔。')).toBeInTheDocument();
    expect((await stored(dbName)).profiles).toHaveLength(2);
  });
});

describe('設定檔編輯器', () => {
  it('改名稱、新增格位區並設定格數和牌面狀態，都會存檔', async () => {
    const user = userEvent.setup();
    const { dbName } = await openEditor();

    const name = within(panel()).getByLabelText('設定檔名稱');
    await user.clear(name);
    await user.type(name, '我的版面');
    expect(screen.getByRole('heading', { level: 1, name: '我的版面' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '新增區域' }));
    await user.click(screen.getByRole('menuitem', { name: '格位區' }));
    expect(within(panel()).getByLabelText('區域名稱')).toHaveValue('格位區');
    const slots = within(panel()).getByLabelText('格數');
    await user.clear(slots);
    await user.type(slots, '5');
    await user.click(within(panel()).getByLabelText('沒有人可見（背面朝上）'));
    expect(zone('格位區')).toHaveAccessibleName(/^格位區，格位區 5 格，背面朝上，/);

    await waitFor(async () => {
      const [profile] = (await stored(dbName)).profiles;
      expect(profile!.name).toBe('我的版面');
      expect(profile!.layout.zones.find((z) => z.kind === 'slots')).toMatchObject({
        name: '格位區',
        slots: 5,
        face: 'none',
      });
    });
  });

  it('牌庫一定是牌堆，可以改由別的牌堆當牌庫；牌庫不能刪除', async () => {
    const user = userEvent.setup();
    const { dbName } = await openEditor();

    await user.click(zone('牌庫'));
    expect(within(panel()).getByLabelText('類型')).toBeDisabled();
    expect(within(panel()).getByRole('button', { name: '刪除區域' })).toBeDisabled();

    await user.click(zone('棄牌區'));
    expect(within(panel()).getByLabelText('類型')).toBeEnabled();
    await user.click(within(panel()).getByLabelText('當作牌庫'));
    expect(within(panel()).getByLabelText('當作牌庫')).toBeChecked();
    expect(within(panel()).getByLabelText('類型')).toBeDisabled();

    await user.click(zone('牌庫'));
    expect(within(panel()).getByRole('button', { name: '刪除區域' })).toBeEnabled();
    await waitFor(async () =>
      expect((await stored(dbName)).profiles[0]!.layout.deckZoneId).toBe('discard'),
    );
  });

  it('選取區域後用方向鍵移動，Shift 加方向鍵調整大小；放不下時不動', async () => {
    const user = userEvent.setup();
    await openEditor();
    act(() => zone('棄牌區').focus());

    const short = /只有 1 列高時/;
    expect(within(panel()).queryByText(short)).not.toBeInTheDocument();
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    expect(zone('棄牌區')).toHaveAccessibleName(/第 11 欄第 3 列，寬 2 格高 1 格$/);
    expect(within(panel()).getByText(short)).toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    expect(zone('棄牌區')).toHaveAccessibleName(/第 11 欄第 4 列，寬 2 格高 1 格$/);
    await user.keyboard('{ArrowLeft}');
    expect(zone('棄牌區')).toHaveAccessibleName(/第 11 欄第 4 列/);
  });

  it('刪除區域時一併拿掉開局程序裡放牌到那裡的步驟', async () => {
    const user = userEvent.setup();
    const { dbName } = await openEditor({
      setup: [{ kind: 'shuffle' }, { kind: 'deal', count: 1, zoneId: 'discard', face: 'none' }],
    });
    await user.click(zone('棄牌區'));
    await user.click(within(panel()).getByRole('button', { name: '刪除區域' }));
    expect(
      await screen.findByText('已刪除「棄牌區」，也拿掉了開局程序裡 1 個放牌到那裡的步驟'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^棄牌區，/ })).not.toBeInTheDocument();
    await waitFor(async () =>
      expect((await stored(dbName)).profiles[0]!.setup).toEqual([{ kind: 'shuffle' }]),
    );
  });

  it('刪除區域後焦點移到「區域」分頁，不會掉回頁首', async () => {
    const user = userEvent.setup();
    await openEditor();
    await user.click(zone('棄牌區'));
    await user.click(within(panel()).getByRole('button', { name: '刪除區域' }));
    expect(await screen.findByText(/已刪除「棄牌區」/)).toBeInTheDocument();
    expect(within(panel()).getByRole('tab', { name: '區域' })).toHaveFocus();
  });

  it('開局程序：往前移、往後移、刪除之後焦點跟著步驟走', async () => {
    const user = userEvent.setup();
    const { dbName } = await openEditor({
      setup: [{ kind: 'shuffle' }, { kind: 'draw', count: 5 }, { kind: 'draw', count: 1 }],
    });
    await user.click(screen.getByRole('tab', { name: /開局程序/ }));
    const button = (name: string) => within(panel()).getByRole('button', { name });

    // 連按兩次往前移，移動的一直是同一步；到第 1 步時往前移停用，焦點改到往後移
    await user.click(button('第 3 步往前移'));
    await waitFor(() => expect(button('第 2 步往前移')).toHaveFocus());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(button('第 1 步往後移')).toHaveFocus());
    await waitFor(async () =>
      expect((await stored(dbName)).profiles[0]!.setup).toEqual([
        { kind: 'draw', count: 1 },
        { kind: 'shuffle' },
        { kind: 'draw', count: 5 },
      ]),
    );

    // 刪掉最後一步，焦點移到新的最後一步；全部刪完移到「新增步驟」
    await user.click(button('刪除第 3 步'));
    await waitFor(() => expect(button('刪除第 2 步')).toHaveFocus());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(button('刪除第 1 步')).toHaveFocus());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(button('新增步驟')).toHaveFocus());
  });

  it('組牌規則：輸入整數就存檔，清空表示不檢查，格式不對時提示', async () => {
    const user = userEvent.setup();
    const { dbName } = await openEditor();
    await user.click(screen.getByRole('tab', { name: '組牌規則' }));

    await user.type(within(panel()).getByLabelText('總張數'), '60');
    await user.type(within(panel()).getByLabelText('同名上限'), '4');
    await waitFor(async () =>
      expect((await stored(dbName)).profiles[0]!.deckRules).toEqual({ size: 60, copyLimit: 4 }),
    );

    await user.clear(within(panel()).getByLabelText('總張數'));
    await user.type(within(panel()).getByLabelText('同名上限'), 'x');
    expect(within(panel()).getByText('請輸入 1 到 999 的整數')).toBeInTheDocument();
    await waitFor(async () =>
      expect((await stored(dbName)).profiles[0]!.deckRules).toEqual({ copyLimit: 4 }),
    );
  });

  it('開局程序：新增、排序、刪除步驟；格位放不下時標出問題', async () => {
    const user = userEvent.setup();
    const { dbName } = await openEditor(withRow);
    await user.click(screen.getByRole('tab', { name: /開局程序/ }));

    await user.click(within(panel()).getByRole('button', { name: '新增步驟' }));
    await user.click(screen.getByRole('menuitem', { name: '從牌庫拿牌放到區域' }));
    await user.selectOptions(within(panel()).getByLabelText('第 3 步放到哪個區域'), '格位區');
    const count = within(panel()).getByLabelText('第 3 步的張數');
    await user.clear(count);
    await user.type(count, '3');
    const problem = '開局程序第 3 步放不下：放到「格位區」的張數超過格數。';
    expect(screen.getAllByText(problem)).toHaveLength(2);

    await user.clear(count);
    await user.type(count, '2');
    expect(screen.queryByText(problem)).not.toBeInTheDocument();

    await user.click(within(panel()).getByRole('button', { name: '第 3 步往前移' }));
    await waitFor(async () =>
      expect((await stored(dbName)).profiles[0]!.setup).toEqual([
        { kind: 'shuffle' },
        { kind: 'deal', count: 2, zoneId: 'row', face: 'both' },
        { kind: 'draw', count: 5 },
      ]),
    );
    await user.click(within(panel()).getByRole('button', { name: '刪除第 1 步' }));
    expect(within(panel()).getByRole('tab', { name: /開局程序/ })).toHaveTextContent('2');
  });

  it('匯出成檔案，內容可以再匯入', async () => {
    const user = userEvent.setup();
    const created: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      created.push(blob as Blob);
      return 'blob:profile';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await openEditor({ name: '我的版面', deckRules: { copyLimit: 3 } });

    await user.click(screen.getByRole('button', { name: '匯出' }));
    expect(click).toHaveBeenCalledOnce();
    expect(await screen.findByText('已匯出「我的版面.json」')).toBeInTheDocument();
    const text = await created[0]!.text();
    expect(JSON.parse(text)).toMatchObject({ type: 'playmat-table-profile', version: 1 });
    expect(readProfileFile(text)).toMatchObject({
      ok: true,
      profile: { name: '我的版面', layout: BASIC_PROFILE.layout, deckRules: { copyLimit: 3 } },
    });
  });

  it('刪除設定檔：原本用它的牌組改用基本設定檔', async () => {
    const user = userEvent.setup();
    const { dbName, profileId } = await seed({}, { cards: true });
    renderWith(dbName, <ProfileEditorPage profileId={profileId} />);
    await screen.findByRole('heading', { level: 1 });
    await user.click(within(panel()).getByRole('button', { name: '刪除設定檔' }));
    expect(
      screen.getByText('有 2 副牌組用這份設定檔，刪除後會改用基本設定檔。'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '刪除' }));

    await waitFor(() => expect(window.location.hash).toBe('#/profiles'));
    const { profiles, decks } = await stored(dbName);
    expect(profiles).toEqual([]);
    expect(decks.map((d) => d.profileId)).toEqual(['basic', 'basic']);
  });
});

describe('自訂設定檔用在牌桌上', () => {
  it('單人牌桌照自訂的版面和開局程序開局', async () => {
    const user = userEvent.setup();
    const { dbName } = await seed(
      {
        ...withRow,
        setup: [
          { kind: 'shuffle' },
          { kind: 'deal', count: 2, zoneId: 'row', face: 'none' },
          { kind: 'draw', count: 4 },
        ],
      },
      { cards: true },
    );
    renderWith(dbName, <SoloPage />);
    const profile = await screen.findByLabelText('牌桌設定檔');
    await waitFor(() =>
      expect(within(profile).getByRole('option', { name: '自訂' })).toBeInTheDocument(),
    );
    await user.selectOptions(profile, '自訂');
    await user.click(screen.getByRole('button', { name: '開始' }));
    await screen.findByRole('main', { name: '牌桌' });

    for (const area of screen.getAllByRole('group', { name: /的區域$/ })) {
      expect(within(area).getByRole('region', { name: '格位區，2 張' })).toBeInTheDocument();
      expect(within(area).getByRole('region', { name: '牌庫，6 張' })).toBeInTheDocument();
    }
  });

  it('建立房間時送出選好的自訂設定檔', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true, code: 'ABC234', seat: 0, token: 't' }), {
          status: 201,
        }),
      ),
    );
    vi.stubGlobal('fetch', fetch);
    const { dbName, profileId } = await seed(withRow);
    renderWith(dbName, <HomePage />);
    await user.selectOptions(await screen.findByLabelText('牌桌設定檔'), '自訂');
    await user.type(screen.getByLabelText('暱稱'), '阿哲');
    await user.click(screen.getByRole('button', { name: '建立房間' }));

    await waitFor(() => expect(window.location.hash).toBe('#/room/ABC234'));
    const body = JSON.parse(
      (fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(body.profile).toEqual({
      id: profileId,
      name: '自訂',
      ...withRow,
      deckRules: {},
      setup: BASIC_PROFILE.setup,
    });
  });
});
