import { fontStack, normalizeFontFamily } from '../../shared/fonts.ts';

/**
 * 把应用字体写到根节点，界面所有用 --app-font 的地方跟着变；
 * 传 null 恢复默认（正文无衬线、标题衬线）。
 * 影集、便签等自带字体设置的内容仍用各自的字体栈，不受这里影响。
 */
export function applyAppFont(value: string | null | undefined): void {
  const root = document.documentElement;
  const font = normalizeFontFamily(value);
  if (!font) {
    root.style.removeProperty('--app-font');
    return;
  }
  root.style.setProperty('--app-font', fontStack(font));
}
