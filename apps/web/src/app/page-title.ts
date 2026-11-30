import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';

/** 分頁標題跟著畫面換，瀏覽器分頁和螢幕報讀器才知道現在在哪一頁。 */
export function pageTitle(hash: string): string {
  const room = /^#\/room\/([\w-]+)$/.exec(hash);
  const section = /^#\/(\w+)/.exec(hash)?.[1];
  const page = room
    ? fill(zhTW.room.title, { code: room[1]! })
    : (
        {
          collection: zhTW.collection.title,
          decks: zhTW.decks.title,
          profiles: zhTW.profiles.title,
          play: zhTW.solo.title,
          simulate: zhTW.simulate.title,
          components: zhTW.gallery.title,
        } as Record<string, string>
      )[section ?? ''];
  return page ? fill(zhTW.app.pageTitle, { page }) : zhTW.app.name;
}
