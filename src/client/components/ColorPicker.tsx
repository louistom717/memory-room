import { useEffect, useRef, useState } from 'react';
import { hexToHsv, hsvToHex, normalizeHexColor, type Hsv } from '../../shared/color.ts';

/**
 * 通用选色盘：色相滑杆 + 饱和度/明度区域 + 十六进制输入。
 * 只保存 #rrggbb，任何能输入颜色的地方都用同一套控件。
 */
export default function ColorPicker({
  value,
  onChange,
  label = '选择颜色',
}: {
  value: string;
  onChange: (hex: string) => void;
  label?: string;
}) {
  const hex = normalizeHexColor(value) ?? '#000000';
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(hex));
  const [draft, setDraft] = useState(hex);
  const lastValue = useRef(hex);
  const dragging = useRef(false);

  // 外部颜色变化时同步回显；自己拖出来的值不打断当前手感。
  useEffect(() => {
    const next = normalizeHexColor(value) ?? '#000000';
    if (next === lastValue.current) return;
    lastValue.current = next;
    setHsv(hexToHsv(next));
    setDraft(next);
  }, [value]);

  const commit = (next: Hsv) => {
    const nextHex = hsvToHex(next.h, next.s, next.v);
    lastValue.current = nextHex;
    setHsv(next);
    setDraft(nextHex);
    onChange(nextHex);
  };

  const pickFromPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const s = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const v = Math.max(0, Math.min(100, (1 - (event.clientY - rect.top) / rect.height) * 100));
    commit({ ...hsv, s, v });
  };

  return (
    <div className="color-picker" role="group" aria-label={label}>
      <div
        className="color-picker-field"
        style={{ background: `hsl(${hsv.h} 100% 50%)` }}
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          dragging.current = true;
          pickFromPointer(event);
        }}
        onPointerMove={(event) => {
          if (dragging.current) pickFromPointer(event);
        }}
        onPointerUp={(event) => {
          dragging.current = false;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
        onLostPointerCapture={() => {
          dragging.current = false;
        }}
      >
        <span className="color-picker-saturation" aria-hidden="true" />
        <span className="color-picker-value" aria-hidden="true" />
        <span
          className="color-picker-cursor"
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            background: hsvToHex(hsv.h, hsv.s, hsv.v),
          }}
        />
      </div>

      <input
        type="range"
        className="color-picker-hue"
        aria-label="色相"
        min={0}
        max={360}
        step={1}
        value={Math.round(hsv.h)}
        onChange={(event) => commit({ ...hsv, h: Number(event.target.value) })}
      />

      <div className="color-picker-hex">
        <span className="color-picker-preview" style={{ background: hsvToHex(hsv.h, hsv.s, hsv.v) }} />
        <input
          className="input color-picker-input"
          aria-label="十六进制颜色"
          value={draft}
          spellCheck={false}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            const next = normalizeHexColor(text);
            if (!next) return;
            lastValue.current = next;
            setHsv(hexToHsv(next));
            onChange(next);
          }}
          onBlur={() => setDraft(normalizeHexColor(draft) ?? hsvToHex(hsv.h, hsv.s, hsv.v))}
        />
      </div>
    </div>
  );
}
