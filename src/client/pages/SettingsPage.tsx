import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.ts';
import { formatBytes } from '../lib/format.ts';
import FontPicker, { APP_FONT_DEFAULT } from '../components/FontPicker.tsx';
import { normalizeFontFamily } from '../../shared/fonts.ts';
import { applyAppFont } from '../lib/appFont.ts';
import {
  DEFAULT_APP_TEXT_SCALE,
  MAX_APP_TEXT_SCALE,
  MIN_APP_TEXT_SCALE,
  migrateAppTextScale,
  parseAppTextScale,
} from '../../shared/appText.ts';
import { applyAppTextScale } from '../lib/appText.ts';
import ColorPicker from '../components/ColorPicker.tsx';
import {
  APP_TEXT_COLOR_FALLBACK,
  APP_TEXT_COLOR_PRESETS,
  parseAppTextColor,
} from '../../shared/appTextColor.ts';
import { applyAppTextColor } from '../lib/appTextColor.ts';
import {
  DEFAULT_HOME_BACKGROUND,
  DEFAULT_HOME_BACKGROUND_TRANSPARENCY,
  HOME_BACKGROUND_KEY,
  HOME_BACKGROUND_OFFSET_X_KEY,
  HOME_BACKGROUND_OFFSET_Y_KEY,
  HOME_BACKGROUND_PRESETS,
  HOME_BACKGROUND_SCALE_KEY,
  HOME_BACKGROUND_TRANSPARENCY_KEY,
  MAX_HOME_BACKGROUND_SCALE,
  MIN_HOME_BACKGROUND_SCALE,
  clampHomeBackgroundOffset,
  homeBackgroundCss,
  homeBackgroundIsDark,
  homeBackgroundOffsetLimit,
  parseHomeBackground,
  parseHomeBackgroundOffset,
  parseHomeBackgroundScale,
  parseHomeBackgroundTransparency,
  serializeHomeBackground,
  serializeHomeBackgroundOffset,
  serializeHomeBackgroundScale,
  serializeHomeBackgroundTransparency,
  type HomeBackground,
} from '../../shared/homeBackground.ts';
import HomeBackdrop from '../components/HomeBackdrop.tsx';
import { notifyHomeBackgroundChanged } from '../lib/homeBackgroundPreference.ts';
import type { PhotoRelinkResult } from '../../shared/types.ts';
import '../styles/settings.css';

export default function SettingsPage() {
  const { bootstrap, toast, refresh } = useApp();
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<{ fileName: string; bytes: number } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<{ warnings: string[]; rollbackDir: string | null } | null>(
    null,
  );
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [relinkFolder, setRelinkFolder] = useState('');
  const [relinking, setRelinking] = useState(false);
  const [relinkResult, setRelinkResult] = useState<PhotoRelinkResult | null>(null);
  const [relinkError, setRelinkError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wallpaperRef = useRef<HTMLInputElement>(null);
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const [appFont, setAppFont] = useState(
    normalizeFontFamily(bootstrap?.app.ui.appFont) ?? APP_FONT_DEFAULT,
  );
  const [appTextScale, setAppTextScale] = useState(
    migrateAppTextScale(bootstrap?.app.ui.appTextScale ?? DEFAULT_APP_TEXT_SCALE),
  );
  const [appTextColor, setAppTextColor] = useState<string | null>(
    parseAppTextColor(bootstrap?.app.ui.appTextColor),
  );
  const textColorSaveTimer = useRef<number | null>(null);

  useEffect(() => {
    setAppFont(normalizeFontFamily(bootstrap?.app.ui.appFont) ?? APP_FONT_DEFAULT);
  }, [bootstrap?.app.ui.appFont]);

  useEffect(() => {
    setAppTextScale(migrateAppTextScale(bootstrap?.app.ui.appTextScale ?? DEFAULT_APP_TEXT_SCALE));
  }, [bootstrap?.app.ui.appTextScale]);

  useEffect(() => {
    setAppTextColor(parseAppTextColor(bootstrap?.app.ui.appTextColor));
  }, [bootstrap?.app.ui.appTextColor]);

  useEffect(
    () => () => {
      if (textColorSaveTimer.current !== null) window.clearTimeout(textColorSaveTimer.current);
    },
    [],
  );

  const chooseAppTextScale = async (value: number) => {
    const previous = appTextScale;
    const next = parseAppTextScale(value);
    setAppTextScale(next);
    applyAppTextScale(next);
    try {
      await api.saveAppTextScale(next);
      refresh();
    } catch (err) {
      setAppTextScale(previous);
      applyAppTextScale(previous);
      toast((err as ApiError).message, 'error');
    }
  };

  const chooseAppTextColor = (value: string | null) => {
    const next = parseAppTextColor(value);
    setAppTextColor(next);
    applyAppTextColor(next);
    // 选色盘拖动时连续触发，防抖后再落盘，避免每一步都写 app.json。
    if (textColorSaveTimer.current !== null) window.clearTimeout(textColorSaveTimer.current);
    textColorSaveTimer.current = window.setTimeout(() => {
      textColorSaveTimer.current = null;
      void api
        .saveAppTextColor(next)
        .then(() => refresh())
        .catch((err) => {
          const saved = parseAppTextColor(bootstrap?.app.ui.appTextColor);
          setAppTextColor(saved);
          applyAppTextColor(saved);
          toast((err as ApiError).message, 'error');
        });
    }, 250);
  };

  const chooseAppFont = async (font: string) => {
    const previous = appFont;
    const next = normalizeFontFamily(font) ?? APP_FONT_DEFAULT;
    setAppFont(next);
    applyAppFont(next === APP_FONT_DEFAULT ? null : next);
    try {
      await api.saveAppFont(next === APP_FONT_DEFAULT ? null : next);
      refresh();
      toast('应用字体已更新');
    } catch (err) {
      setAppFont(previous);
      applyAppFont(previous === APP_FONT_DEFAULT ? null : previous);
      toast((err as ApiError).message, 'error');
    }
  };
  const [homeBackground, setHomeBackground] = useState<HomeBackground>(() => {
    try {
      return parseHomeBackground(window.localStorage.getItem(HOME_BACKGROUND_KEY));
    } catch {
      return parseHomeBackground(null);
    }
  });
  const [backgroundTransparency, setBackgroundTransparency] = useState(() => {
    try {
      return parseHomeBackgroundTransparency(
        window.localStorage.getItem(HOME_BACKGROUND_TRANSPARENCY_KEY),
      );
    } catch {
      return parseHomeBackgroundTransparency(null);
    }
  });
  const [backgroundScale, setBackgroundScale] = useState(() => {
    try {
      return parseHomeBackgroundScale(window.localStorage.getItem(HOME_BACKGROUND_SCALE_KEY));
    } catch {
      return parseHomeBackgroundScale(null);
    }
  });
  const [backgroundOffsetX, setBackgroundOffsetX] = useState(() => {
    try {
      return parseHomeBackgroundOffset(window.localStorage.getItem(HOME_BACKGROUND_OFFSET_X_KEY));
    } catch {
      return parseHomeBackgroundOffset(null);
    }
  });
  const [backgroundOffsetY, setBackgroundOffsetY] = useState(() => {
    try {
      return parseHomeBackgroundOffset(window.localStorage.getItem(HOME_BACKGROUND_OFFSET_Y_KEY));
    } catch {
      return parseHomeBackgroundOffset(null);
    }
  });
  const backgroundOffsetLimit = homeBackgroundOffsetLimit(backgroundScale);

  const persistBackgroundPreference = (key: string, value: string) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      toast('浏览器禁止了本地存储，壁纸调整只在本次打开时生效', 'error');
    }
  };

  const changeBackgroundScale = (value: number) => {
    const next = parseHomeBackgroundScale(String(value));
    const nextX = clampHomeBackgroundOffset(backgroundOffsetX, next);
    const nextY = clampHomeBackgroundOffset(backgroundOffsetY, next);
    setBackgroundScale(next);
    setBackgroundOffsetX(nextX);
    setBackgroundOffsetY(nextY);
    persistBackgroundPreference(HOME_BACKGROUND_SCALE_KEY, serializeHomeBackgroundScale(next));
    persistBackgroundPreference(HOME_BACKGROUND_OFFSET_X_KEY, serializeHomeBackgroundOffset(nextX));
    persistBackgroundPreference(HOME_BACKGROUND_OFFSET_Y_KEY, serializeHomeBackgroundOffset(nextY));
    notifyHomeBackgroundChanged();
  };

  const changeBackgroundOffset = (axis: 'x' | 'y', value: number) => {
    const next = clampHomeBackgroundOffset(value, backgroundScale);
    if (axis === 'x') setBackgroundOffsetX(next);
    else setBackgroundOffsetY(next);
    persistBackgroundPreference(
      axis === 'x' ? HOME_BACKGROUND_OFFSET_X_KEY : HOME_BACKGROUND_OFFSET_Y_KEY,
      serializeHomeBackgroundOffset(next),
    );
    notifyHomeBackgroundChanged();
  };

  const changeBackgroundTransparency = (value: number) => {
    const next = parseHomeBackgroundTransparency(String(value));
    setBackgroundTransparency(next);
    try {
      window.localStorage.setItem(
        HOME_BACKGROUND_TRANSPARENCY_KEY,
        serializeHomeBackgroundTransparency(next),
      );
    } catch {
      toast('浏览器禁止了本地存储，透明度只在本次打开时生效', 'error');
    }
    notifyHomeBackgroundChanged();
  };

  const chooseHomeBackground = (background: HomeBackground) => {
    try {
      window.localStorage.setItem(HOME_BACKGROUND_KEY, serializeHomeBackground(background));
    } catch {
      toast('浏览器禁止了本地存储，首页背景只在本次打开时生效', 'error');
    }
    setHomeBackground(background);
    notifyHomeBackgroundChanged();
    toast('首页背景已更新');
  };

  const importWallpaper = async (file: File) => {
    setWallpaperBusy(true);
    try {
      const job = await api.importPhotos([file]);
      // 用本次上传回传的照片 id：重复导入时也必须落到用户刚选的那张，
      // 不能取“最新导入的照片”，否则第二次换图会退回上一张壁纸。
      const photoId = job.photoIds?.[0];
      if (!photoId) throw new Error(job.failures[0]?.reason ?? '导入完成但没找到照片');
      chooseHomeBackground({ kind: 'photo', photoId });
      refresh();
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setWallpaperBusy(false);
      if (wallpaperRef.current) wallpaperRef.current.value = '';
    }
  };

  const runExport = async () => {
    setExporting(true);
    setExported(null);
    try {
      const result = await api.exportBackup();
      const link = document.createElement('a');
      link.href = result.downloadUrl;
      link.download = result.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setExported({ fileName: result.fileName, bytes: result.bytes });
      toast('备份包已开始下载');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setExporting(false);
    }
  };

  const runRestore = async (file: File) => {
    if (!window.confirm('恢复会用备份包替换当前全部数据。当前数据会保留一份回滚副本，确定继续吗？')) {
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    setRestoring(true);
    setRestoreError(null);
    setRestoreResult(null);
    try {
      const result = await api.restoreBackup(file);
      setRestoreResult({ warnings: result.warnings, rollbackDir: result.rollbackDir });
      refresh();
      toast('备份已恢复，刷新页面后生效');
    } catch (err) {
      setRestoreError((err as ApiError).message);
    } finally {
      setRestoring(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const runRelink = async () => {
    const folder = relinkFolder.trim();
    if (!folder) {
      toast('请先填写照片原图所在的文件夹', 'error');
      return;
    }
    setRelinking(true);
    setRelinkError(null);
    setRelinkResult(null);
    try {
      const result = await api.relinkPhotos(folder);
      setRelinkResult(result);
      if (result.converted > 0) {
        refresh();
        toast(`已把 ${result.converted} 张照片整理为硬链接`);
      } else {
        toast('这次没有需要整理的照片');
      }
    } catch (err) {
      setRelinkError((err as ApiError).message);
    } finally {
      setRelinking(false);
    }
  };

  const backgroundDark = homeBackgroundIsDark(homeBackground);

  return (
    <div
      className={`page settings-page settings-bg-${homeBackground.kind}${
        backgroundDark ? ' settings-dark' : ''
      }`}
      style={
        homeBackground.kind === 'preset'
          ? ({ background: homeBackgroundCss(homeBackground) } as CSSProperties)
          : undefined
      }
    >
      <HomeBackdrop
        background={homeBackground}
        transparency={backgroundTransparency}
        scale={backgroundScale}
        offsetX={backgroundOffsetX}
        offsetY={backgroundOffsetY}
      />
      <div className="page-inner settings-inner">
        <p className="eyebrow">数据</p>
        <h1>备份与恢复</h1>
        <p className="settings-lead">
          所有照片与文字都在这台电脑的数据目录里。备份包是一个 zip，直接下载到浏览器默认的下载目录；它不会写回数据目录，所以数据目录永远是干净、不膨胀的。
        </p>

        {bootstrap?.readOnly && (
          <div className="alert-bar">
            <span>数据文件损坏，应用处于只读模式。恢复备份前不会写入任何数据。</span>
          </div>
        )}
        {bootstrap && bootstrap.alerts.length > 0 && (
          <div className="settings-alerts">
            {bootstrap.alerts.map((alert, index) => (
              <p key={index}>{alert.message}</p>
            ))}
          </div>
        )}

        <section className="settings-block">
          <div className="settings-block-head">
            <h2>导出备份</h2>
            <span className="muted small">{bootstrap ? `${bootstrap.counts.photos} 张照片` : ''}</span>
          </div>
          <p className="muted">
            打包 app.json、library 下的全部 JSON、原图与缩略图。导出期间请保持页面打开。
          </p>
          <div className="settings-actions">
            <button className="btn" disabled={exporting} onClick={() => void runExport()}>
              {exporting ? '正在打包…' : '导出备份并下载'}
            </button>
            {exported && (
              <span className="settings-hint">
                {exported.fileName} · {formatBytes(exported.bytes)}
              </span>
            )}
          </div>
        </section>

        <section className="settings-block">
          <div className="settings-block-head">
            <h2>从备份恢复</h2>
          </div>
          <p className="muted">
            选择一个备份 zip。会先校验文件齐全、JSON 可解析、抽样照片可读；通过后才替换数据，并把当前数据保留为回滚副本。
          </p>
          <div className="settings-actions">
            <button className="btn ghost" disabled={restoring} onClick={() => fileRef.current?.click()}>
              {restoring ? '正在恢复…' : '选择备份文件'}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void runRestore(file);
              }}
            />
          </div>
          {restoreError && <p className="settings-error">恢复失败：{restoreError}（当前数据未改动）</p>}
          {restoreResult && (
            <div className="settings-success">
              <p>恢复完成。刷新页面后生效。</p>
              {restoreResult.rollbackDir && <p className="muted small">回滚副本：{restoreResult.rollbackDir}</p>}
              {restoreResult.warnings.length > 0 && (
                <ul>
                  {restoreResult.warnings.map((warning, index) => (
                    <li key={index}>{warning}</li>
                  ))}
                </ul>
              )}
              <button className="btn small" onClick={() => window.location.reload()}>
                刷新页面
              </button>
            </div>
          )}
        </section>

        <section className="settings-block">
          <div className="settings-block-head">
            <h2>应用字体</h2>
            <span className="muted small">全站生效</span>
          </div>
          <p className="muted">
            导航、按钮、标题与正文都会使用这里的字体。影集、便签、拍立得里单独设置过的字体保持原样。
          </p>
          <div className="settings-app-font">
            <FontPicker value={appFont} allowDefault onChange={(font) => void chooseAppFont(font)} />
          </div>
          <div className="settings-text-size">
            <label htmlFor="app-text-size">
              <span>文字大小</span>
              <span className="settings-text-size-value">{appTextScale.toFixed(1)}×</span>
            </label>
            <input
              id="app-text-size"
              type="range"
              min={MIN_APP_TEXT_SCALE}
              max={MAX_APP_TEXT_SCALE}
              step={0.1}
              value={appTextScale}
              onChange={(e) => void chooseAppTextScale(Number(e.target.value))}
            />
            <p className="muted small">
              1.0 为当前字号；只调整文字，不改变背景图片尺寸。影集、便签、拍立得里单独设置的字号不受影响。
            </p>
          </div>
        </section>

        <section className="settings-block">
          <div className="settings-block-head">
            <h2>文字颜色</h2>
            <span className="muted small">全站生效</span>
          </div>
          <p className="muted">
            导航、按钮、标题与正文都会使用这里的颜色。影集、便签、拍立得里单独设置过的颜色保持原样。
          </p>
          <div className="settings-text-color">
            <ColorPicker
              value={appTextColor ?? APP_TEXT_COLOR_FALLBACK}
              label="界面文字颜色"
              onChange={(color) => chooseAppTextColor(color)}
            />
            <button
              type="button"
              className="btn ghost small"
              onClick={() => chooseAppTextColor(null)}
              disabled={appTextColor === null}
            >
              恢复默认颜色
            </button>
            <div className="settings-text-color-presets" role="group" aria-label="深色文字预设">
              {APP_TEXT_COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`text-color-preset ${
                    appTextColor === preset.color ? 'active' : ''
                  }`}
                  aria-pressed={appTextColor === preset.color}
                  title={`界面文字颜色 · ${preset.label}`}
                  onClick={() => chooseAppTextColor(preset.color)}
                >
                  <span
                    className="text-color-preset-dot"
                    style={{ background: preset.color }}
                    aria-hidden="true"
                  />
                  {preset.label}
                </button>
              ))}
            </div>
            {backgroundDark && (
              <p className="muted small">
                深色背景上界面文字会自动改用浅色；选好的颜色会保存，切回浅色背景后按原色显示。
              </p>
            )}
          </div>
        </section>

        <section className="settings-block">
          <div className="settings-block-head">
            <h2>首页背景</h2>
            <span className="muted small">保存在本机</span>
          </div>
          <p className="muted">选一套低饱和的背景，或导入一张自己的图片。首页打开时会直接使用。</p>
          <div className="home-bg-presets" role="group" aria-label="首页背景预设">
            {HOME_BACKGROUND_PRESETS.map((preset) => (
              <button
                key={preset.id}
                className={`home-bg-chip ${
                  homeBackground.kind === 'preset' && homeBackground.id === preset.id ? 'active' : ''
                }`}
                style={{ background: preset.css }}
                aria-label={`首页背景 ${preset.label}`}
                onClick={() => chooseHomeBackground({ kind: 'preset', id: preset.id })}
              >
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
          <div className="settings-actions">
            <button
              className="btn ghost"
              disabled={wallpaperBusy}
              onClick={() => wallpaperRef.current?.click()}
            >
              {wallpaperBusy ? '正在导入…' : '导入自定义壁纸'}
            </button>
            {homeBackground.kind === 'photo' && (
              <button
                className="btn text small"
                onClick={() => chooseHomeBackground(DEFAULT_HOME_BACKGROUND)}
              >
                恢复默认背景
              </button>
            )}
            <input
              ref={wallpaperRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importWallpaper(file);
              }}
            />
          </div>
          {homeBackground.kind === 'photo' && (
            <>
              <div className="settings-transparency">
                <label htmlFor="wallpaper-transparency">
                  <span>背景图片透明度</span>
                  <span className="settings-transparency-value">{backgroundTransparency}%</span>
                </label>
                <input
                  id="wallpaper-transparency"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={backgroundTransparency}
                  onChange={(e) => changeBackgroundTransparency(Number(e.target.value))}
                />
                <p className="muted small">
                  50% 是当前默认外观；数值越大，图片越淡。
                  {backgroundTransparency === DEFAULT_HOME_BACKGROUND_TRANSPARENCY ? '（默认）' : ''}
                </p>
              </div>
              <div className="settings-wallpaper-control">
                <label htmlFor="wallpaper-scale">
                  <span>壁纸大小</span>
                  <span className="settings-wallpaper-control-value">
                    {backgroundScale.toFixed(1)}×
                  </span>
                </label>
                <input
                  id="wallpaper-scale"
                  type="range"
                  min={MIN_HOME_BACKGROUND_SCALE}
                  max={MAX_HOME_BACKGROUND_SCALE}
                  step={0.1}
                  value={backgroundScale}
                  onChange={(e) => changeBackgroundScale(Number(e.target.value))}
                />
                <p className="muted small">1 倍即图片刚好铺满窗口；放大后可在下方移动位置。</p>
              </div>
              <div className="settings-wallpaper-control">
                <label htmlFor="wallpaper-offset-x">
                  <span>左右位置</span>
                  <span className="settings-wallpaper-control-value">{backgroundOffsetX}%</span>
                </label>
                <input
                  id="wallpaper-offset-x"
                  type="range"
                  min={-backgroundOffsetLimit}
                  max={backgroundOffsetLimit}
                  step={1}
                  value={backgroundOffsetX}
                  disabled={backgroundOffsetLimit === 0}
                  onChange={(e) => changeBackgroundOffset('x', Number(e.target.value))}
                />
                <p className="muted small">
                  可移动范围随大小变化，1 倍时不可平移；图片边缘不会进入窗口内，始终不露白边。
                </p>
              </div>
              <div className="settings-wallpaper-control">
                <label htmlFor="wallpaper-offset-y">
                  <span>上下位置</span>
                  <span className="settings-wallpaper-control-value">{backgroundOffsetY}%</span>
                </label>
                <input
                  id="wallpaper-offset-y"
                  type="range"
                  min={-backgroundOffsetLimit}
                  max={backgroundOffsetLimit}
                  step={1}
                  value={backgroundOffsetY}
                  disabled={backgroundOffsetLimit === 0}
                  onChange={(e) => changeBackgroundOffset('y', Number(e.target.value))}
                />
              </div>
            </>
          )}
        </section>

        <section className="settings-block">
          <div className="settings-block-head">
            <h2>数据目录</h2>
          </div>
          <p className="settings-path">{bootstrap?.dataDir ?? './data'}</p>
          <p className="muted">
            也可以直接整包拷贝这个目录完成备份；把整个目录放回新位置后，用 <code>MEMORY_DATA_DIR</code>{' '}
            指向它启动即可继续使用。
          </p>
        </section>

        <section className="settings-block">
          <div className="settings-block-head">
            <h2>整理照片存储</h2>
            <span className="muted small">回收重复占用的空间</span>
          </div>
          <p className="muted">
            导入时照片会在数据目录里再存一份。填写照片原图所在的文件夹，程序会按内容哈希找回匹配的原图，把数据目录里的副本替换为指向原图的硬链接：同一张照片只占一份磁盘空间，删除照片时也只移除数据目录里的那一份，不会动你的原始文件。
          </p>
          <p className="muted small">
            只有与数据目录在同一分区的原图能转换；找不到、跨分区或校验不通过的照片会保持原样。
          </p>
          <div className="settings-relink">
            <input
              type="text"
              value={relinkFolder}
              placeholder="例如 D:\照片\2024"
              disabled={relinking}
              onChange={(e) => setRelinkFolder(e.target.value)}
            />
            <button className="btn" disabled={relinking} onClick={() => void runRelink()}>
              {relinking ? '正在整理…' : '开始整理'}
            </button>
          </div>
          {relinkError && <p className="settings-error">整理失败：{relinkError}</p>}
          {relinkResult && (
            <div className="settings-success">
              <p>
                整理完成，共 {relinkResult.total} 张已导入照片，文件夹内检查了 {relinkResult.scanned} 个文件。
              </p>
              <ul>
                <li>已转换为硬链接：{relinkResult.converted}</li>
                <li>找不到原图：{relinkResult.notFound}</li>
                <li>跨分区跳过：{relinkResult.crossDevice}</li>
                <li>校验失败：{relinkResult.failed}</li>
              </ul>
            </div>
          )}
        </section>

        <footer className="settings-foot">
          <Link to="/" className="btn text small">
            回首页
          </Link>
          <span className="muted small">运行期不联网 · 照片与文字只在本机</span>
        </footer>
      </div>
    </div>
  );
}
