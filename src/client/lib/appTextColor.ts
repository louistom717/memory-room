import { parseAppTextColor } from '../../shared/appTextColor.ts';

/**
 * 把界面文字颜色写到根节点；未设置（或清除）时移除变量，保持现有墨色。
 * 影集、便签、拍立得等自带配色的容器会把 --app-text-color 重置为无效，不受影响。
 */
export function applyAppTextColor(value: string | null | undefined): void {
  const root = document.documentElement;
  const color = parseAppTextColor(value);
  if (!color) {
    root.style.removeProperty('--app-text-color');
    return;
  }
  root.style.setProperty('--app-text-color', color);
}
