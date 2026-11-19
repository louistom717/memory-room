import { useMemo } from 'react';
import { EN_FONTS, ZH_FONTS, isFontInstalled, type FontOption } from '../../shared/fonts.ts';

let installedCache: Set<string> | null = null;

/** 用 canvas 实测本机字体：不打包字体文件，只探测是否已安装。 */
function detectInstalled(): Set<string> {
  if (installedCache) return installedCache;
  const result = new Set<string>();
  if (typeof document === 'undefined') {
    installedCache = result;
    return result;
  }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return result;
  const measure = (font: string, text: string) => {
    ctx.font = `16px ${font}`;
    return ctx.measureText(text).width;
  };
  for (const font of [...ZH_FONTS, ...EN_FONTS]) {
    if (isFontInstalled(font.id, measure)) result.add(font.id);
  }
  installedCache = result;
  return result;
}

function optionsFor(fonts: FontOption[], installed: Set<string>) {
  return fonts.map((font) => ({
    id: font.id,
    label: installed.has(font.id) ? font.label : `${font.label}（本机未安装）`,
  }));
}

/**
 * 字体下拉：中文 / 英文分组，本机未安装的条目会标注并自动回退到相近字体，
 * 不会让文字变成空白或方框。
 */
export default function FontPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (fontFamily: string) => void;
}) {
  const installed = useMemo(detectInstalled, []);
  const zh = useMemo(() => optionsFor(ZH_FONTS, installed), [installed]);
  const en = useMemo(() => optionsFor(EN_FONTS, installed), [installed]);
  return (
    <select
      className="select font-select"
      aria-label="字体"
      value={value || 'serif'}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="serif">衬线（默认）</option>
      <option value="sans">无衬线（默认）</option>
      <optgroup label="中文字体">
        {zh.map((font) => (
          <option key={font.id} value={font.id}>
            {font.label}
          </option>
        ))}
      </optgroup>
      <optgroup label="英文字体">
        {en.map((font) => (
          <option key={font.id} value={font.id}>
            {font.label}
          </option>
        ))}
      </optgroup>
    </select>
  );
}
