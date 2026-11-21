import { appTextScaleFactor } from '../../shared/appText.ts';

/**
 * 把界面文字倍率写到根节点；50%（倍率 1）时移除变量，保持原始字号。
 * 影集、便签、拍立得等自带字号的容器会把 --app-text-scale 重置为无效，不受影响。
 */
export function applyAppTextScale(percent: number | null | undefined): void {
  const root = document.documentElement;
  if (percent === null || percent === undefined) {
    root.style.removeProperty('--app-text-scale');
    return;
  }
  const factor = appTextScaleFactor(percent);
  if (factor === 1) {
    root.style.removeProperty('--app-text-scale');
    return;
  }
  root.style.setProperty('--app-text-scale', String(factor));
}
