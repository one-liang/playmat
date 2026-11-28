/**
 * 牌桌的功能性動畫：移動、抽牌、翻面、洗牌。每個都在 0.2 秒左右，
 * 系統開啟「減少動態效果」時全部不播。
 */

const DURATION = 200;
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

export function reducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function canAnimate(el: Element): el is HTMLElement {
  return el instanceof HTMLElement && typeof el.animate === 'function';
}

export interface CardSnapshot {
  rect: DOMRect;
  shown: boolean;
}

/** 記下牌桌上每張牌現在的位置和正反面，操作之後拿來比對。 */
export function captureCards(root: HTMLElement): Map<string, CardSnapshot> {
  const map = new Map<string, CardSnapshot>();
  for (const el of root.querySelectorAll<HTMLElement>('[data-card-id]')) {
    map.set(el.dataset.cardId!, {
      rect: el.getBoundingClientRect(),
      shown: el.dataset.shown === 'true',
    });
  }
  return map;
}

/**
 * 從記下的位置滑到新的位置；原本不在畫面上的牌（剛抽到、剛發出來）從 source 滑過來。
 * 正反面變了的牌加上翻面動畫。
 */
export function playCardMoves(
  root: HTMLElement,
  before: Map<string, CardSnapshot>,
  source: (el: HTMLElement) => DOMRect | null,
): void {
  if (reducedMotion()) return;
  for (const el of root.querySelectorAll<HTMLElement>('[data-card-id]')) {
    if (!canAnimate(el)) continue;
    const prev = before.get(el.dataset.cardId!);
    const now = el.getBoundingClientRect();
    const from = prev?.rect ?? source(el);
    const frames: Keyframe[] = [];
    if (from) {
      const dx = from.left + from.width / 2 - (now.left + now.width / 2);
      const dy = from.top + from.height / 2 - (now.top + now.height / 2);
      const scale = now.width > 0 ? from.width / now.width : 1;
      const resized = Math.abs(scale - 1) > 0.02;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || resized) {
        frames.push(
          { translate: `${dx}px ${dy}px`, scale: resized ? String(scale) : '1' },
          { translate: '0 0', scale: '1' },
        );
      }
    }
    if (frames.length > 0) el.animate(frames, { duration: DURATION, easing: EASE });
    if (prev && prev.shown !== (el.dataset.shown === 'true')) flip(el);
  }
}

/** 翻面：橫向壓扁再展開。 */
export function flip(el: HTMLElement): void {
  if (reducedMotion() || !canAnimate(el)) return;
  el.animate([{ scale: '0 1' }, { scale: '1 1' }], { duration: DURATION, easing: EASE });
}

/** 洗牌：牌堆左右晃兩下。 */
export function shake(el: HTMLElement): void {
  if (reducedMotion() || !canAnimate(el)) return;
  el.animate(
    [
      { translate: '0 0' },
      { translate: '-4px 0' },
      { translate: '4px 0' },
      { translate: '-2px 0' },
      { translate: '0 0' },
    ],
    { duration: 260, easing: 'ease-out' },
  );
}
