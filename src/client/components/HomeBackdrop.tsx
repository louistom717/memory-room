import {
  homeBackgroundPhotoUrl,
  homeBackgroundTransform,
  homeBackgroundWash,
  type HomeBackground,
} from '../../shared/homeBackground.ts';

interface HomeBackdropProps {
  background: HomeBackground;
  transparency: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

/**
 * 自定义壁纸的底层画面：固定铺满视口，只随窗口尺寸变化。
 * 页面内容高度、文字倍率都不会改变这里的图片尺寸。
 */
export default function HomeBackdrop({
  background,
  transparency,
  scale,
  offsetX,
  offsetY,
}: HomeBackdropProps) {
  const url = homeBackgroundPhotoUrl(background);
  if (!url) return null;

  return (
    <div className="home-backdrop" aria-hidden="true">
      <img
        src={url}
        alt=""
        draggable={false}
        style={{ transform: homeBackgroundTransform(scale, offsetX, offsetY) }}
      />
      <div
        className="home-backdrop-wash"
        style={{ background: `rgba(249, 246, 239, ${homeBackgroundWash(transparency)})` }}
      />
    </div>
  );
}
