import { COVER_PRESETS, coverTexts, coverTintRegions } from '../../shared/coverPresets.ts';
import { pageRatioCss, textFlow, textFlowStyle, textFontSize, type AlbumTextBlock } from '../../shared/albumLayout.ts';
import { fontStack } from '../../shared/fonts.ts';
import { wallGradientCss } from '../../shared/wall.ts';
import CoverWash from './CoverWash.tsx';
import RichText from './RichText.tsx';
import type { CSSProperties } from 'react';
import type { AlbumPageRatio, AlbumTypography, CoverPreset } from '../../shared/types.ts';

export default function AlbumCover({
  preset,
  title,
  photoId,
  photoCount = 0,
  className = '',
  textBlocks,
  photoSize = '1600',
  pageRatio,
  themeColor,
  themeColors,
  typography,
}: {
  preset: CoverPreset;
  title: string;
  photoId?: string | null;
  photoCount?: number;
  className?: string;
  /** 封面页上的文字框；传入时全部按用户编辑后的内容与位置渲染 */
  textBlocks?: AlbumTextBlock[];
  /** 书架缩略图用 640 即可；阅读、排版与 PDF 一律用 original 原图，不裁切不重编码 */
  photoSize?: '640' | '1600' | 'original';
  /** 预览画幅：与影集页面比例一致；不传时沿用 2:3 默认（阅读页由容器拉伸，不需要传）。 */
  pageRatio?: AlbumPageRatio;
  /** 封面主题色：只影响当前版式的底色，未改动区域沿用预设。 */
  themeColor?: string | null;
  /** 多区域主题色：键为「版式:区域」或区域 id，覆盖对应区域颜色。 */
  themeColors?: Record<string, string> | null;
  /** 文字排列：与阅读页、PDF 共用同一套写作方向与横竖排。 */
  typography?: Pick<AlbumTypography, 'textDirection' | 'textOrientation' | 'textVerticalAlign'> | null;
}) {
  const meta = COVER_PRESETS[preset];
  const text = coverTexts(preset, title, photoCount);
  const hasBlocks = Boolean(textBlocks && textBlocks.length > 0);
  const flow = textFlowStyle(textFlow(typography));
  const tint: Record<string, string> = {};
  for (const region of coverTintRegions(preset)) {
    const value = themeColors?.[`${preset}:${region.id}`] ?? themeColors?.[region.id];
    if (value) tint[region.id] = value;
  }
  const style = {
    ...(pageRatio ? { aspectRatio: pageRatioCss(pageRatio) } : {}),
    ...(tint.base || themeColor ? { '--cover-tone': tint.base ?? themeColor } : {}),
    ...(tint.band ? { '--cover-band': tint.band } : {}),
    ...(tint.lower ? { '--cover-lower': tint.lower } : {}),
  } as CSSProperties;

  return (
    <div
      className={`album-cover-art cover-${preset} ${className}`.trim()}
      data-cover-preset={preset}
      style={Object.keys(style).length > 0 ? style : undefined}
    >
      {photoId ? (
        <img
          className="cover-subject"
          src={photoSize === 'original' ? `/media/original/${photoId}` : `/media/thumb/${photoId}/${photoSize}`}
          alt=""
        />
      ) : (
        <div className="cover-placeholder" aria-label={meta.placeholder}>
          <span>{meta.placeholder}</span>
        </div>
      )}
      <CoverWash />
      {hasBlocks ? (
        textBlocks!.map((block) => {
          const gradient = wallGradientCss(block.colorGradient);
          return (
            <span
              key={block.id}
              className={`cover-text ${block.role ?? 'body'}`}
              style={{
                left: `${block.x * 100}%`,
                top: `${block.y * 100}%`,
                width: `${block.w * 100}%`,
                height: `${block.h * 100}%`,
                color: gradient ? 'transparent' : block.color,
                ...(gradient
                  ? {
                      backgroundImage: gradient,
                      WebkitBackgroundClip: 'text',
                      backgroundClip: 'text',
                    }
                  : {}),
                fontFamily: fontStack(block.fontFamily ?? 'serif'),
                fontWeight: block.bold ? 700 : 400,
                fontSize: `${textFontSize(block)}cqw`,
                ...flow,
              }}
            >
              {block.text ? <RichText text={block.text} fontRuns={block.fontRuns} /> : null}
            </span>
          );
        })
      ) : (
        <>
          <span className="cover-monogram" aria-hidden="true">
            {text.monogram}
          </span>
          <span className="cover-masthead">{text.masthead}</span>
          {text.kicker ? <span className="cover-kicker">{text.kicker}</span> : null}
          <span className="cover-main-title">{text.title}</span>
          <span className="cover-columns">
            {text.columns.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </span>
          {text.credit ? <span className="cover-credit">{text.credit}</span> : null}
        </>
      )}
    </div>
  );
}
