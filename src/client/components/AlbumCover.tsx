import { COVER_PRESETS, coverTexts } from '../../shared/coverPresets.ts';
import { pageRatioCss, textFlow, textFlowStyle, textFontSize, type AlbumTextBlock } from '../../shared/albumLayout.ts';
import { fontStack } from '../../shared/fonts.ts';
import CoverWash from './CoverWash.tsx';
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
  /** 封面主题色：覆盖版式默认底色，照片留白与占位一起跟随。 */
  themeColor?: string | null;
  /** 文字排列：与阅读页、PDF 共用同一套写作方向与横竖排。 */
  typography?: Pick<AlbumTypography, 'textDirection' | 'textOrientation'> | null;
}) {
  const meta = COVER_PRESETS[preset];
  const text = coverTexts(preset, title, photoCount);
  const hasBlocks = Boolean(textBlocks && textBlocks.length > 0);
  const flow = textFlowStyle(textFlow(typography));
  const style = {
    ...(pageRatio ? { aspectRatio: pageRatioCss(pageRatio) } : {}),
    ...(themeColor ? { '--cover-tone': themeColor } : {}),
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
        textBlocks!.map((block) => (
          <span
            key={block.id}
            className={`cover-text ${block.role ?? 'body'}`}
            style={{
              left: `${block.x * 100}%`,
              top: `${block.y * 100}%`,
              width: `${block.w * 100}%`,
              height: `${block.h * 100}%`,
              color: block.color,
              fontFamily: fontStack(block.fontFamily ?? 'serif'),
              fontSize: `${textFontSize(block)}cqw`,
              ...flow,
            }}
          >
            {block.text}
          </span>
        ))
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
