import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { api, type CutoutPayload } from '../api.ts';
import { useApp } from '../state.ts';
import type { Sticker } from '../../shared/types.ts';

type BrushMode = 'erase' | 'restore';

export interface StickerStudioProps {
  file: File;
  onClose: () => void;
  onSaved: (sticker: Sticker) => void;
}

/**
 * 导入一张图片 → 本地模型抠图 → 对比原图与结果 → 手动擦除 / 找回 → 命名存进贴纸库。
 * 抠图失败（没识别出主体）时可以直接改用原图，流程不会卡住。
 */
export function StickerStudio({ file, onClose, onSaved }: StickerStudioProps) {
  const { toast } = useApp();
  const [originalUrl] = useState(() => URL.createObjectURL(file));
  const [cutout, setCutout] = useState<CutoutPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<BrushMode>('erase');
  const [brush, setBrush] = useState(36);
  const [peekOriginal, setPeekOriginal] = useState(false);
  const [useOriginal, setUseOriginal] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  /** 未编辑的抠图结果，用于「找回误删」 */
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const strokeRef = useRef<{ last: { x: number; y: number } | null; active: boolean }>({
    last: null,
    active: false,
  });

  useEffect(() => () => URL.revokeObjectURL(originalUrl), [originalUrl]);

  // 进来自动抠图：模型在本机跑，不联网
  useEffect(() => {
    let cancelled = false;
    setCutout(null);
    setError(null);
    api
      .cutout(file, file.name)
      .then((payload) => {
        if (!cancelled) setCutout(payload);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  const sourceUrl = useOriginal ? originalUrl : (cutout?.png ?? null);

  // 结果（或退回的原图）画进画布，同时另存一份底图
  useEffect(() => {
    if (!sourceUrl) return;
    let cancelled = false;
    setReady(false);
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);

      const base = document.createElement('canvas');
      base.width = image.naturalWidth;
      base.height = image.naturalHeight;
      base.getContext('2d')?.drawImage(image, 0, 0);
      baseRef.current = base;
      setReady(true);
    };
    image.onerror = () => {
      if (!cancelled) setError('图片加载失败，换一张试试');
    };
    image.src = sourceUrl;
    return () => {
      cancelled = true;
    };
  }, [sourceUrl]);

  const paint = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0) return;
      const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
      const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
      // 笔刷大小按屏幕像素计，换算回图片像素
      const radius = Math.max(1, (brush * (canvas.width / rect.width)) / 2);
      const last = strokeRef.current.last;

      if (mode === 'erase') {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.lineWidth = radius * 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(last?.x ?? x, last?.y ?? y);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.restore();
      } else {
        const base = baseRef.current;
        if (!base) return;
        // 从底图里把这一小块画回来：颜色和透明度都能一起还原
        const stamps = last ? Math.max(1, Math.ceil(Math.hypot(x - last.x, y - last.y) / radius)) : 1;
        for (let step = last ? 1 : 0; step <= stamps; step += 1) {
          const ratio = last ? step / stamps : 1;
          const px = last ? last.x + (x - last.x) * ratio : x;
          const py = last ? last.y + (y - last.y) * ratio : y;
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(base, 0, 0);
          ctx.restore();
        }
      }
      strokeRef.current.last = { x, y };
    },
    [brush, mode],
  );

  const startStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!ready) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    strokeRef.current = { last: null, active: true };
    paint(event);
  };

  const moveStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!strokeRef.current.active) return;
    paint(event);
  };

  const endStroke = () => {
    strokeRef.current = { last: null, active: false };
  };

  const save = async () => {
    const canvas = canvasRef.current;
    if (!canvas || saving || !ready) return;
    setSaving(true);
    try {
      // 全擦掉就没有可保存的主体了，先拦一下
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      let opaque = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 8) opaque += 1;
      if (opaque === 0) {
        toast('贴纸已经被擦空了，先找回一点再保存', 'error');
        return;
      }
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('无法导出贴纸');
      const { sticker } = await api.createSticker({
        blob,
        name: name.trim(),
        source: useOriginal ? 'original' : 'cutout',
      });
      onSaved(sticker);
    } catch (err) {
      toast(`保存贴纸失败：${(err as Error).message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="scrim above-drawer" onClick={onClose} />
      <div className="modal sticker-studio" role="dialog" aria-modal="true" aria-label="做一张贴纸">
        <header className="sticker-studio-head">
          <h3>做一张贴纸</h3>
          <button className="sticker-studio-close" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </header>

        {error ? <p className="sticker-studio-error">{error}</p> : null}
        {!error && !cutout ? <p className="sticker-studio-loading">正在本机抠图…</p> : null}

        {cutout ? (
          <>
            {!cutout.ok && !useOriginal ? (
              <div className="sticker-studio-hint">
                <span>没识别出明显主体（{cutout.reason}），可以手动补一补，或者直接用原图做贴纸。</span>
                <button className="btn small" onClick={() => setUseOriginal(true)}>
                  用原图做贴纸
                </button>
              </div>
            ) : null}

            <div className={`sticker-studio-stage ${peekOriginal ? 'is-peeking' : ''}`}>
              <canvas
                ref={canvasRef}
                className="sticker-studio-canvas"
                onPointerDown={startStroke}
                onPointerMove={moveStroke}
                onPointerUp={endStroke}
                onPointerCancel={endStroke}
                onPointerLeave={endStroke}
              />
              {peekOriginal ? (
                <img className="sticker-studio-original" src={originalUrl} alt="原图对比" />
              ) : null}
            </div>

            <div className="sticker-studio-tools">
              <button
                className={mode === 'erase' ? 'is-active' : ''}
                onClick={() => setMode('erase')}
              >
                擦掉多余
              </button>
              <button
                className={mode === 'restore' ? 'is-active' : ''}
                onClick={() => setMode('restore')}
              >
                找回误删
              </button>
              <label className="sticker-studio-brush">
                笔刷
                <input
                  type="range"
                  min={8}
                  max={80}
                  value={brush}
                  onChange={(event) => setBrush(Number(event.target.value))}
                />
              </label>
              <button
                className={peekOriginal ? 'is-active' : ''}
                onPointerDown={() => setPeekOriginal(true)}
                onPointerUp={() => setPeekOriginal(false)}
                onPointerLeave={() => setPeekOriginal(false)}
              >
                按住看原图
              </button>
              {useOriginal ? (
                <button onClick={() => setUseOriginal(false)}>用回抠图结果</button>
              ) : (
                <button onClick={() => setUseOriginal(true)}>用原图做贴纸</button>
              )}
            </div>

            <p className="sticker-studio-meta muted">
              {useOriginal
                ? '当前使用原图'
                : `本机模型抠图 ${cutout.durationMs} ms · 主体占比 ${Math.round(cutout.coverage * 100)}%`}
              {' · '}
              输出 {cutout.width}×{cutout.height}
            </p>

            <div className="sticker-studio-save">
              <input
                value={name}
                maxLength={40}
                placeholder="给贴纸起个名字（可留空）"
                onChange={(event) => setName(event.target.value)}
              />
              <button className="btn primary" disabled={saving || !ready} onClick={() => void save()}>
                {saving ? '保存中…' : '保存进贴纸库'}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
