import { useEffect, useState } from 'react';
import {
  HOME_BACKGROUND_KEY,
  HOME_BACKGROUND_OFFSET_X_KEY,
  HOME_BACKGROUND_OFFSET_Y_KEY,
  HOME_BACKGROUND_SCALE_KEY,
  HOME_BACKGROUND_TRANSPARENCY_KEY,
  parseHomeBackground,
  parseHomeBackgroundOffset,
  parseHomeBackgroundScale,
  parseHomeBackgroundTransparency,
  type HomeBackground,
} from '../../shared/homeBackground.ts';

/** 同一标签页内通知其他页面立刻同步背景；跨标签页仍由 storage 事件负责。 */
export const HOME_BACKGROUND_EVENT = 'memory-room:home-background-changed';

export interface HomeBackgroundPreference {
  background: HomeBackground;
  transparency: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

function readItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 读取首页背景及其壁纸参数；任何一项损坏都回退到默认值。 */
export function readHomeBackgroundPreference(): HomeBackgroundPreference {
  return {
    background: parseHomeBackground(readItem(HOME_BACKGROUND_KEY)),
    transparency: parseHomeBackgroundTransparency(readItem(HOME_BACKGROUND_TRANSPARENCY_KEY)),
    scale: parseHomeBackgroundScale(readItem(HOME_BACKGROUND_SCALE_KEY)),
    offsetX: parseHomeBackgroundOffset(readItem(HOME_BACKGROUND_OFFSET_X_KEY)),
    offsetY: parseHomeBackgroundOffset(readItem(HOME_BACKGROUND_OFFSET_Y_KEY)),
  };
}

export function notifyHomeBackgroundChanged(): void {
  window.dispatchEvent(new Event(HOME_BACKGROUND_EVENT));
}

/** 订阅首页背景偏好：设置页改动后立即生效，无需刷新。 */
export function useHomeBackgroundPreference(): HomeBackgroundPreference {
  const [preference, setPreference] = useState(readHomeBackgroundPreference);

  useEffect(() => {
    const sync = () => setPreference(readHomeBackgroundPreference());
    window.addEventListener('storage', sync);
    window.addEventListener(HOME_BACKGROUND_EVENT, sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(HOME_BACKGROUND_EVENT, sync);
    };
  }, []);

  return preference;
}
