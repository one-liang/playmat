/**
 * 亂數來源由外部注入：伺服器用密碼學等級的亂數，測試用固定種子重現結果。
 */

export interface Rng {
  /** 回傳 0 到 maxExclusive - 1 之間均勻分布的整數。 */
  int(maxExclusive: number): number;
}

/** 固定種子的亂數（mulberry32），只給測試和起手模擬使用，不可用於對局。 */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (max) => Math.floor(next() * max) };
}

/** Web Crypto 的最小介面；瀏覽器、Worker、Node 都有，由呼叫端傳入。 */
export interface RandomSource {
  getRandomValues(array: Uint32Array): Uint32Array;
}

/** 密碼學等級的亂數，用拒絕取樣避免取餘數造成的偏差。用法：cryptoRng(crypto)。 */
export function cryptoRng(crypto: RandomSource): Rng {
  const buf = new Uint32Array(1);
  return {
    int(max) {
      if (!Number.isInteger(max) || max <= 0 || max > 2 ** 32) {
        throw new RangeError(`亂數範圍不正確：${max}`);
      }
      const limit = 2 ** 32 - (2 ** 32 % max);
      for (;;) {
        crypto.getRandomValues(buf);
        const v = buf[0]!;
        if (v < limit) return v % max;
      }
    },
  };
}

/** Fisher-Yates 洗牌，回傳新陣列。 */
export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const ID_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789';

/** 產生不帶任何卡片資訊的實例識別碼。 */
export function newInstanceId(rng: Rng, taken: (id: string) => boolean): string {
  for (;;) {
    let id = '';
    for (let i = 0; i < 8; i++) id += ID_CHARS[rng.int(ID_CHARS.length)];
    if (!taken(id)) return id;
  }
}
