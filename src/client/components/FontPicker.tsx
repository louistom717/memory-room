import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EN_FONTS,
  ZH_FONTS,
  fontPickerItems,
  fontStack,
  isFontInstalled,
  type FontOption,
} from '../../shared/fonts.ts';

let installedCache: Set<string> | null = null;

/** 用 canvas 实测本机字体：打包字体固定可用，其余探测本机是否安装。 */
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
  return fontPickerItems(fonts, installed);
}

const DEFAULT_ITEMS = [
  { id: 'serif', label: '衬线（默认）', family: 'var(--serif)' },
  { id: 'sans', label: '无衬线（默认）', family: 'var(--sans)' },
];

/** 设置页的“不覆盖”选项：应用字体保持现状，仍由正文 / 标题各自决定。 */
export const APP_FONT_DEFAULT = 'default';

/**
 * 字体下拉：每个选项直接用该字体自身渲染，未安装的商业字体用内置替身渲染并标注。
 * 不使用原生 select，因为浏览器会用系统菜单字体绘制 option，看不出字形差异。
 */
export default function FontPicker({
  value,
  onChange,
  allowDefault = false,
}: {
  value: string;
  onChange: (fontFamily: string) => void;
  /** 设置页额外提供“默认（保持现状）”，影集与便签不显示这一项 */
  allowDefault?: boolean;
}) {
  const installed = useMemo(detectInstalled, []);
  const zh = useMemo(() => optionsFor(ZH_FONTS, installed), [installed]);
  const en = useMemo(() => optionsFor(EN_FONTS, installed), [installed]);
  const defaultItems = useMemo(
    () =>
      allowDefault
        ? [
            { id: APP_FONT_DEFAULT, label: '默认（保持现状）', family: 'var(--sans)' },
            ...DEFAULT_ITEMS.map((item) => ({
              ...item,
              label: item.id === 'serif' ? '衬线' : '无衬线',
            })),
          ]
        : DEFAULT_ITEMS,
    [allowDefault],
  );
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selectedLabel =
    defaultItems.find((item) => item.id === value)?.label ??
    [...zh, ...en].find((item) => item.id === value)?.label ??
    defaultItems[0].label;

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  const renderOption = (item: { id: string; label: string; disabled: boolean }) => (
    <button
      key={item.id}
      type="button"
      role="option"
      aria-selected={value === item.id}
      disabled={item.disabled}
      className={`font-picker-option ${value === item.id ? 'active' : ''}`}
      style={{ fontFamily: fontStack(item.id) }}
      onClick={() => pick(item.id)}
    >
      <span className="font-picker-label">{item.label}</span>
      <span className="font-picker-sample" aria-hidden="true">
        Aa 永
      </span>
    </button>
  );

  return (
    <div className="font-picker" ref={rootRef}>
      <button
        type="button"
        className="select font-select font-picker-trigger"
        aria-label="字体"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="font-picker-value" style={{ fontFamily: fontStack(value || 'serif') }}>
          {selectedLabel}
        </span>
        <span className="font-picker-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="font-picker-menu" role="listbox" aria-label="字体">
          {defaultItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={value === item.id}
              className={`font-picker-option ${value === item.id ? 'active' : ''}`}
              style={{ fontFamily: item.family }}
              onClick={() => pick(item.id)}
            >
              <span className="font-picker-label">{item.label}</span>
            </button>
          ))}
          <p className="font-picker-group">中文字体</p>
          {zh.map(renderOption)}
          <p className="font-picker-group">英文字体</p>
          {en.map(renderOption)}
        </div>
      )}
    </div>
  );
}
