import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const cover = readFileSync(new URL('../../src/client/components/AlbumCover.tsx', import.meta.url), 'utf8');
const albumsPage = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');

describe('文字检查器留白', () => {
  it('文字内容不再被拉长，右栏从顶部起排，字体组整体上收', () => {
    expect(css).toMatch(/\.layout-inspector-inline\s*\{[^}]*grid-template-areas:\s*"main side"/s);
    // 旧的三列并排会让颜色盘撑高整行，留下大片空白
    expect(css).not.toMatch(/grid-template-columns:\s*minmax\(0,\s*1\.4fr\)/);
    // 左栏自己竖排：文字内容在上，文字排列紧接其下
    expect(css).toMatch(/\.layout-inspect-main\s*\{[^}]*display:\s*grid/s);
    expect(css).toMatch(/\.layout-inspect-side\s*\{[^}]*display:\s*grid/s);
    // 右列不再被拉伸，输入框也不再 flex:1 撑满
    expect(css).toMatch(/\.layout-inspector-inline\s*\{[^}]*align-items:\s*start/s);
    expect(css).toMatch(/\.layout-inspector-inline \.layout-inspect-text \.textarea\s*\{[^}]*flex:\s*none/s);
  });

  it('文字内容框改为拖拽下边框调高，关闭原生右下角缩放', () => {
    expect(css).toMatch(/\.layout-inspect-text\s*\{[^}]*position:\s*relative/s);
    // 拖拽条横跨输入框底边，不再是左下角的小把手
    expect(css).toMatch(/\.layout-textarea-grip\s*\{[^}]*left:\s*0/s);
    expect(css).toMatch(/\.layout-textarea-grip\s*\{[^}]*right:\s*0/s);
    expect(css).toMatch(/\.layout-textarea-grip\s*\{[^}]*cursor:\s*ns-resize/s);
    expect(css).not.toMatch(/\.layout-textarea-grip\s*\{[^}]*nesw-resize/s);
    expect(css).toMatch(/\.layout-inspector-inline \.layout-inspect-text \.textarea\s*\{[^}]*resize:\s*none/s);
    expect(editor).toContain('clampTextBoxHeight(state.startHeight, event.clientY - state.startY)');
    expect(editor).toContain('aria-label="拖动下边框调整文字内容框高度"');
  });
});

describe('影集编辑器布局：照片可越出页边', () => {
  it('排版画布显示越界照片，阅读页仍裁到页边界', () => {
    expect(css).toMatch(/\.layout-canvas\s*\{[^}]*overflow:\s*visible/s);
    expect(css).toMatch(/\.reader-page\s*\{[^}]*overflow:\s*hidden/s);
  });

  it('拖动与缩放照片时传 allowOverflow，文字仍夹在页内', () => {
    expect(editor).toMatch(/clampPosition\([\s\S]*?element\.kind === 'photo',\s*\)/);
    expect(editor).toMatch(/scalePhotoBox\(resize\.box, resize\.aspect, deltaW, deltaH, undefined, resize\.pageRatio, true\)/);
    expect(editor).toMatch(
      /resizePhotoBoxAnchored\([\s\S]*?undefined,\s*resize\.pageRatio,\s*true,\s*\)/,
    );
  });
});

describe('影集编辑器布局：按参考图重排', () => {
  it('页面缩略图区只露出前六页，多余页面在区域内滚轮查看', () => {
    expect(css).toMatch(/\.layout-pages\s*\{[^}]*max-height:\s*186px/s);
    expect(css).toMatch(/\.layout-pages\s*\{[^}]*overflow-y:\s*auto/s);
    expect(css).toMatch(/\.layout-pages\s*\{[^}]*overscroll-behavior:\s*contain/s);
  });

  it('照片库只占两行高度，其余在库内滚动，不把左栏撑高', () => {
    expect(css).toMatch(/\.layout-studio\s*\{[^}]*align-items:\s*stretch/s);
    // 限高后不再用 flex:1 吃掉整栏高度，改由两行缩略图决定
    expect(css).toMatch(/\.layout-photo-field\s*\{[^}]*flex:\s*0 1 auto/s);
    expect(css).toMatch(/\.layout-photo-field\s*\{[^}]*min-height:\s*0/s);
    // cqw 只能查询祖先容器；picker 自己是滚动容器，容器类型必须放在父级字段上
    expect(css).toMatch(/\.layout-photo-field\s*\{[^}]*container-type:\s*inline-size/s);
    expect(css).not.toMatch(/\.layout-photo-picker\s*\{[^}]*container-type/s);
    expect(css).toMatch(
      /\.layout-photo-picker\s*\{[^}]*max-height:\s*calc\(2 \* \(\(100cqw - 16px\) \/ 3\) \+ 10px\)/s,
    );
    expect(css).toMatch(/\.layout-photo-picker\s*\{[^}]*overflow-y:\s*auto/s);
    expect(css).toMatch(/\.layout-photo-picker\s*\{[^}]*overscroll-behavior:\s*contain/s);
  });

  it('文字内容、字体、字号与颜色移到右侧预览下方，按 3 → 5 → 6 排列', () => {
    const canvasFoot = editor.indexOf('layout-canvas-foot');
    const inspector = editor.indexOf('layout-inspector layout-inspector-inline');
    expect(canvasFoot).toBeGreaterThan(-1);
    expect(inspector).toBeGreaterThan(canvasFoot);
    const text = editor.indexOf('layout-inspect-text');
    const font = editor.indexOf('layout-inspect-font');
    const style = editor.indexOf('layout-inspect-style');
    expect(text).toBeGreaterThan(inspector);
    expect(font).toBeGreaterThan(text);
    expect(style).toBeGreaterThan(font);
    expect(css).toMatch(/\.layout-inspector-inline\s*\{[^}]*grid-template-columns/s);
  });

  it('正文/标题的 4 号框已删除', () => {
    expect(editor).not.toContain("{ role: 'body' }");
    expect(editor).not.toContain("{ role: 'title' }");
  });
});

describe('影集排版：往本页加照片自动避让', () => {
  it('照片与文字都算障碍，排不下时只提示不叠放', () => {
    expect(editor).toContain('(page?.elements ?? []).map((el) => boxOf(el))');
    expect(editor).toContain('planPhotoPlacement(obstacles, aspect, pageRatioValue)');
    expect(editor).toContain('本页已排不下完整照片');
    expect(editor).not.toContain('新照片已叠放');
    expect(editor).not.toContain('findFreeBox(photos, size.w, size.h)');
  });
});

describe('影集排版：文字排列', () => {
  it('文字排列归入左栏、紧跟文字内容输入框，而不是检查器整行页脚', () => {
    // 参考图：目标位置是左栏「文字内容」输入框正下方，与字体/字号颜色分居左右两栏
    const main = editor.indexOf('className="layout-inspect-main"');
    const text = editor.indexOf('className="field layout-inspect-text"');
    const flow = editor.indexOf('className="field layout-text-flow"');
    const side = editor.indexOf('className="layout-inspect-side"');
    const font = editor.indexOf('className="field layout-inspect-font"');
    expect(main).toBeGreaterThan(-1);
    expect(main).toBeLessThan(text);
    // 文字排列留在左栏内、紧接文字内容，整个右栏都排在它之后
    expect(text).toBeLessThan(flow);
    expect(flow).toBeLessThan(side);
    expect(side).toBeLessThan(font);
    expect(css).toMatch(/\.layout-inspect-main\s*\{[^}]*display:\s*grid/s);
    expect(css).not.toContain('.layout-inspector-inline .layout-text-flow');
  });

  it('排版步骤提供从左到右 / 从右到左 / 横排 / 竖排四个选项', () => {
    expect(editor).toContain('<span>文字排列</span>');
    expect(editor).toContain('textDirection: direction');
    expect(editor).toContain('textOrientation: orientation');
    for (const label of ['从左到右', '从右到左', '横排', '竖排', '上对齐', '下对齐']) {
      expect(editor).toContain(label);
    }
    expect(editor).toContain('textVerticalAlign: align');
  });

  it('画布、阅读页、书架封面与 PDF 共用同一套文字排列', () => {
    // 编辑器画布
    expect(editor).toContain('...textFlowStyle(textFlow(typo))');
    // 阅读页文本框与封面
    expect(reader).toContain('textFlowStyle(textFlow(album.typography))');
    expect(reader).toContain('...flow');
    expect(reader).toContain('typography={album.typography}');
    // 书架缩略图
    expect(albumsPage).toContain('typography={album.typography}');
    expect(cover).toContain('textFlowStyle(textFlow(typography))');
    expect(cover).toContain('...flow');
    // PDF：右到左右对齐、竖排逐字成列
    expect(pdf).toContain('textFlow(album.typography)');
    expect(pdf).toContain('rtl: rightToLeft');
    expect(pdf).toContain('vertical: verticalText');
  });
});

describe('块内分段字体', () => {
  it('文字内容框记录选区，改字体只作用于选中段，无选区整块生效', () => {
    expect(editor).toContain('textSelectionRef.current = {');
    expect(editor).toContain('applyFontToRange(text, element.fontRuns, selection.start, selection.end, fontFamily)');
    // 点击字体按钮前先读输入框的实时选区，避免 onSelect 未及时写入或用旧选区
    expect(editor).toContain('area.selectionStart');
    expect(editor).toContain('area.selectionEnd');
    expect(editor).toContain('fontRuns: boldRuns.length > 0 ? boldRuns : undefined');
    expect(editor).toContain('retargetFontRuns(');
    expect(editor).toContain('<RichText');
  });

  it('预览画布上的文字可直接选中，并与输入框共用同一份选区', () => {
    expect(editor).toContain("document.addEventListener('selectionchange', onSelectionChange)");
    expect(editor).toContain("startElement.querySelector('.layout-text')");
    expect(editor).toContain('textSelectionRef.current = { id: elementId, start: from, end: to }');
    // 画布选中后同步高亮输入框中的同一段
    expect(editor).toContain('area.setSelectionRange(from, to)');
    expect(editor).toContain('data-element-id={element.id}');
    expect(css).toMatch(/\.layout-el\.text \.layout-text\s*\{[^}]*user-select:\s*text/s);
    // 文字块内按下不再启动拖动，交给浏览器原生选字；移动改用顶部把手
    expect(editor).toContain("(event.target as HTMLElement).closest('.layout-text')");
    expect(css).toMatch(/\.layout-move\s*\{[^}]*cursor:\s*move/s);
  });

  it('阅读页与书架封面按段渲染，PDF 逐字带字体换行', () => {
    expect(reader).toContain('<RichText text={block.text} fontRuns={block.fontRuns} />');
    expect(cover).toContain('<RichText text={block.text} fontRuns={block.fontRuns} />');
    expect(pdf).toContain('styledChars(tb.text, tb.fontRuns');
    expect(pdf).toContain('wrapStyledChars');
  });
});

describe('字体：加粗开关', () => {
  it('字体组提供加粗开关，再点一次取消；有选区时只改选中段', () => {
    expect(editor).toContain('aria-pressed={selectedElement.bold === true}');
    expect(editor).toContain('onClick={() => toggleBold(selectedElement.id)}');
    expect(editor).toContain('applyBoldToRange(text, element.fontRuns, selection.start, selection.end, next)');
    expect(editor).toContain('boldAt(text, element.fontRuns, selection.start, element.bold === true)');
    expect(editor).toContain('文字加粗');
  });

  it('点字体/加粗控件时不让输入框失焦，保住实时选区', () => {
    expect(editor).toContain('onMouseDown={(event) => event.preventDefault()}');
  });

  it('加粗在编辑器、阅读页、书架封面与 PDF 都参与渲染', () => {
    expect(editor).toContain('fontWeight: element.bold ? 700 : undefined');
    expect(reader).toContain('fontWeight: block.bold ? 700 : undefined');
    expect(cover).toContain('fontWeight: block.bold ? 700 : undefined');
    // PDF 每段都携带字重，无真粗体时用轻微重描模拟
    expect(pdf).toContain('const bold = segment.bold ?? baseBold');
    expect(pdf).toContain('if (bold)');
  });
});
