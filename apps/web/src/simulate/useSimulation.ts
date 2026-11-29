import type { SimCounts } from '@playmat/table-core';
import { useEffect, useState } from 'react';
import type { SimulationRequest, SimulationRunner } from './runner';

/** 設定改了之後等一下再開始，連續調整時不會每一下都重跑。 */
const DEBOUNCE_MS = 150;

export interface Finished {
  key: string;
  counts: SimCounts;
  seconds: number;
}

export interface SimulationView {
  /** 這組設定的結果；設定改了、還沒跑完時是 null。 */
  current: Finished | null;
  /** 上一次跑完的結果，跑新的一次時先淡淡地顯示它。 */
  last: Finished | null;
  running: boolean;
  /** 這次已經完成的次數。 */
  done: number;
  failed: boolean;
}

/**
 * 設定一改就在背景重新模擬，上一次還沒跑完的會取消。
 * request 要用 useMemo 包起來，內容沒變時保持同一個物件；nonce 加一可以用同樣的設定再跑一次。
 */
export function useSimulation(
  runner: SimulationRunner,
  request: SimulationRequest | null,
  nonce: number,
): SimulationView {
  const key = request ? `${nonce}:${JSON.stringify(request)}` : null;
  const [finished, setFinished] = useState<Finished | null>(null);
  const [progress, setProgress] = useState<{ key: string; done: number } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!request || key === null) return;
    let active = true;
    const timer = setTimeout(() => {
      const started = performance.now();
      runner
        .run(request, (done) => {
          if (active) setProgress({ key, done });
        })
        .then(
          (counts) => {
            if (!active || !counts) return;
            setFinished({ key, counts, seconds: (performance.now() - started) / 1000 });
          },
          () => {
            if (active) setFailedKey(key);
          },
        );
    }, DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
      runner.cancel();
    };
  }, [runner, request, key]);

  const current = finished && finished.key === key ? finished : null;
  const failed = key !== null && failedKey === key;
  return {
    current,
    last: finished,
    running: key !== null && !current && !failed,
    done: progress && progress.key === key ? progress.done : 0,
    failed,
  };
}
