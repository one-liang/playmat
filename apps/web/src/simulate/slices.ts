import {
  addCounts,
  createSimulation,
  emptyCounts,
  seededRng,
  type SimCard,
  type SimCounts,
  type SimTarget,
  type TableProfile,
} from '@playmat/table-core';

/** 一次起手模擬要的資料。 */
export interface SimulationRequest {
  profile: TableProfile;
  cards: SimCard[];
  targets: SimTarget[];
  runs: number;
}

/** 每一批大約跑多久（毫秒）就讓出執行緒，回報進度、看看有沒有被取消。 */
const SLICE_MS = 30;

const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * 分批模擬：批次大小跟著速度調整，讓每一批大約 SLICE_MS 毫秒。
 * 每批之間讓出執行緒，stopped() 是 true 就停下來回傳 null。Worker 和主執行緒共用。
 */
export async function runInSlices(
  request: SimulationRequest,
  seed: number,
  onProgress: (done: number) => void,
  stopped: () => boolean,
): Promise<SimCounts | null> {
  const created = createSimulation(request.profile, request.cards, request.targets);
  if (!created.ok) throw new Error(`無法模擬：${created.problem.code}`);
  const rng = seededRng(seed);
  let counts = emptyCounts(request.targets.length);
  let batch = 500;
  while (counts.runs < request.runs) {
    const n = Math.min(batch, request.runs - counts.runs);
    const started = performance.now();
    counts = addCounts(counts, created.simulation.run(n, rng));
    const elapsed = performance.now() - started;
    if (elapsed < SLICE_MS / 2) batch *= 2;
    onProgress(counts.runs);
    if (counts.runs < request.runs) {
      await nextTick();
      if (stopped()) return null;
    }
  }
  return counts;
}

export type ToWorker =
  { type: 'run'; id: number; request: SimulationRequest; seed: number } | { type: 'cancel' };

export type FromWorker =
  | { type: 'progress'; id: number; done: number }
  | { type: 'done'; id: number; counts: SimCounts }
  | { type: 'error'; id: number; message: string };
