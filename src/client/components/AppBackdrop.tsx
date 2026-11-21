import { homeBackgroundCss, homeBackgroundIsDark } from '../../shared/homeBackground.ts';
import { useHomeBackgroundPreference } from '../lib/homeBackgroundPreference.ts';
import HomeBackdrop from './HomeBackdrop.tsx';

/**
 * 模块页（影集、随心贴、日历）共用首页当前选定的背景。
 * 预设渐变铺成固定视口层；自定义壁纸复用 HomeBackdrop，
 * 透明度、大小、平移和不露白边的规则与首页完全一致。
 */
export default function AppBackdrop() {
  const { background, transparency, scale, offsetX, offsetY } =
    useHomeBackgroundPreference();

  if (background.kind === 'photo') {
    return (
      <HomeBackdrop
        background={background}
        transparency={transparency}
        scale={scale}
        offsetX={offsetX}
        offsetY={offsetY}
      />
    );
  }

  const dark = homeBackgroundIsDark(background);
  return (
    <div
      className={`app-backdrop${dark ? ' app-backdrop-dark' : ''}`}
      style={{ background: homeBackgroundCss(background) }}
      aria-hidden="true"
    />
  );
}
