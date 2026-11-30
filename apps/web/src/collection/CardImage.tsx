import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useCardImage } from './collection-context';
import styles from './CardImage.module.css';

export interface CardImageProps {
  imageId: string;
  /** 空字串表示裝飾用，旁邊已經有卡名。 */
  alt: string;
  /** 捲到畫面附近才讀卡圖，用在很長的格狀列表。 */
  lazy?: boolean;
  className?: string;
  /** 讀不到卡圖時改顯示的內容，例如卡名；沒給就留著空位。 */
  fallback?: ReactNode;
}

/** 卡圖。讀取中顯示牌墊色的空位，比例固定，畫面不會跳動。 */
export function CardImage({ imageId, alt, lazy = false, className, fallback }: CardImageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useNearViewport(ref, lazy);
  const loaded = useCardImage(imageId, visible);
  // 圖檔壞掉、瀏覽器解不開時，當成讀不到
  const [broken, setBroken] = useState<string | null>(null);
  const url = loaded && loaded === broken ? null : loaded;
  if (url === null && fallback !== undefined) return <>{fallback}</>;
  return (
    <div ref={ref} className={[styles.frame, className].filter(Boolean).join(' ')}>
      {url && (
        <img
          src={url}
          alt={alt}
          className={styles.image}
          draggable={false}
          onError={() => setBroken(url)}
        />
      )}
    </div>
  );
}

function useNearViewport(ref: RefObject<HTMLElement | null>, enabled: boolean): boolean {
  const [near, setNear] = useState(!enabled || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (near || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near, ref]);
  return near;
}
