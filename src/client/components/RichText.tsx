import { textSegments } from '../../shared/albumLayout.ts';
import { fontStack } from '../../shared/fonts.ts';
import type { AlbumFontRun } from '../../shared/types.ts';

/**
 * 按 fontRuns 把一段文字拆成多个 span，每段用各自的字体渲染。
 * 没有分段时直接输出原文字，旧数据与无选区场景完全走原路径。
 */
export default function RichText({
  text,
  fontRuns,
}: {
  text: string;
  fontRuns?: AlbumFontRun[] | null;
}) {
  const segments = textSegments(text, fontRuns);
  if (segments.length <= 1) return <>{text}</>;
  return (
    <>
      {segments.map((segment, index) =>
        segment.fontFamily ? (
          <span key={`${index}-${segment.start}`} style={{ fontFamily: fontStack(segment.fontFamily) }}>
            {segment.text}
          </span>
        ) : (
          <span key={`${index}-${segment.start}`}>{segment.text}</span>
        ),
      )}
    </>
  );
}
