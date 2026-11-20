import { textSegments } from '../../shared/albumLayout.ts';
import { fontStack } from '../../shared/fonts.ts';
import type { AlbumFontRun } from '../../shared/types.ts';

/**
 * 按 fontRuns 把一段文字拆成多个 span，每段用各自的字体与字重渲染。
 * 没有分段时直接输出原文字，旧数据与无选区场景完全走原路径。
 * 注意不能因为只有一个分段就提前返回：整段被选区覆盖时同样需要渲染覆盖样式。
 */
export default function RichText({
  text,
  fontRuns,
}: {
  text: string;
  fontRuns?: AlbumFontRun[] | null;
}) {
  const segments = textSegments(text, fontRuns);
  const styled = segments.some((segment) => segment.fontFamily || segment.bold !== undefined);
  if (!styled) return <>{text}</>;
  return (
    <>
      {segments.map((segment) => {
        const style: React.CSSProperties = {};
        if (segment.fontFamily) style.fontFamily = fontStack(segment.fontFamily);
        if (segment.bold !== undefined) style.fontWeight = segment.bold ? 700 : 400;
        return (
          <span key={`${segment.start}-${segment.end}`} style={Object.keys(style).length > 0 ? style : undefined}>
            {segment.text}
          </span>
        );
      })}
    </>
  );
}
