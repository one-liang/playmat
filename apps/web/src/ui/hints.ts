import { useCallback, useState } from 'react';

const KEY = 'playmat:dismissed-hints';

function readDismissed(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** 新手提示：按過「知道了」就不再出現，記在這個瀏覽器裡。 */
export function useHint(id: string): [shown: boolean, dismiss: () => void] {
  const [shown, setShown] = useState(() => !readDismissed().includes(id));
  const dismiss = useCallback(() => {
    setShown(false);
    try {
      const list = readDismissed();
      if (!list.includes(id)) window.localStorage.setItem(KEY, JSON.stringify([...list, id]));
    } catch {
      // 記不住的話，下次打開還會再出現一次
    }
  }, [id]);
  return [shown, dismiss];
}
