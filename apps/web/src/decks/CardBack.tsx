import { CardImage } from '../collection/CardImage';
import imageStyles from '../collection/CardImage.module.css';
import defaultBack from './card-back.svg';

/** 牌組的牌背；back 是 null 時顯示內建牌背。 */
export function CardBack({
  back,
  alt,
  className,
}: {
  back: string | null;
  alt: string;
  className?: string;
}) {
  if (back) return <CardImage imageId={back} alt={alt} className={className} />;
  return (
    <div className={[imageStyles.frame, className].filter(Boolean).join(' ')}>
      <img src={defaultBack} alt={alt} className={imageStyles.image} draggable={false} />
    </div>
  );
}
