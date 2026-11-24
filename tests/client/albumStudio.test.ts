import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

/** 截取编辑器中两个锚点之间的片段，用来断言某块界面的实现方式。 */
export function sliceBetween(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  expect(from, `找不到起点 ${start}`).toBeGreaterThanOrEqual(0);
  const to = source.indexOf(end, from + start.length);
  expect(to, `找不到终点 ${end}`).toBeGreaterThan(from);
  return source.slice(from, to);
}

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('影集排版：往本页加照片用预览图', () => {
  it('照片列表渲染缩略图，不再用文件名下拉框', () => {
    const block = sliceBetween(editor, '<span>往本页加照片</span>', '＋ 文字');
    expect(block).toContain('layout-photo-picker');
    expect(block).toContain('<img');
    expect(block).toContain("thumbUrl(photo, '240')");
    expect(block).not.toContain('<select');
    expect(block).not.toContain('<option');
  });

  it('每张预览图都能直接加入本页', () => {
    const block = sliceBetween(editor, '<span>往本页加照片</span>', '＋ 文字');
    expect(block).toContain('onClick={() => addPhotoToPage(photo.id)}');
  });

  it('预览格铺满方框，避免缩略图被拉伸变形', () => {
    const body = rule('.layout-photo-option img');
    expect(body).toMatch(/width:\s*100%/);
    expect(body).toMatch(/height:\s*100%/);
    expect(body).toMatch(/object-fit:\s*cover/);
  });
});

describe('影集排版：照片边界就是画面边界', () => {
  it('画布元素按照片原图比例收框后再定位和夹取', () => {
    expect(editor).toContain('fitPhotoBox');
    expect(editor).toContain('const box = boxOf(element);');
    expect(editor).toContain('box.x * 100');
    expect(editor).toContain('box.w * 100');
    expect(editor).toMatch(
      /clampPosition\(\s*drag\.origX \+ dx,\s*drag\.origY \+ dy,\s*drag\.boxW,\s*drag\.boxH,\s*element\.kind === 'photo',\s*\)/,
    );
  });

  it('选中框画在内侧，不再额外撑出一圈外围边框', () => {
    const body = rule('.layout-el.selected');
    expect(body).toMatch(/outline-offset:\s*-2px/);
    expect(body).not.toMatch(/outline-offset:\s*1px/);
  });
});

describe('影集排版：左侧栏可以加空白页', () => {
  it('页工具区同时提供文字页与空白页入口', () => {
    expect(editor).toContain('＋ 文字页');
    expect(editor).toContain('＋ 空白页');
    expect(editor).toContain('onClick={addBlankPage}');
  });

  it('空白页是一个没有任何元素的新页', () => {
    const fn = sliceBetween(editor, 'const addBlankPage = () => {', 'const removePage');
    expect(fn).toContain("newElementId('page')");
    expect(fn).toMatch(/elements:\s*\[\]/);
  });

  it('三个页工具按钮在窄侧栏里自动换行，不会挤出边界', () => {
    const body = rule('.layout-page-tools');
    expect(body).toMatch(/flex-wrap:\s*wrap/);
  });
});

describe('影集排版：新页插在当前页之后', () => {
  it('文字页和空白页都按当前选中页的下一位插入', () => {
    for (const anchor of ['const addTextOnlyPage = () => {', 'const addBlankPage = () => {']) {
      const fn = sliceBetween(editor, anchor, anchor.startsWith('const addTextOnlyPage') ? 'const addBlankPage' : 'const removePage');
      expect(fn).toContain('Math.min(layoutPageIndex + 1, pages.length)');
      expect(fn).toContain('insertAt(pages, at, page)');
      expect(fn).toContain('setLayoutPageIndex(at)');
    }
  });
});

describe('影集排版：文字颜色可调', () => {
  it('选中文字后有颜色色板和自定义取色器', () => {
    expect(editor).toContain('TEXT_COLORS');
    expect(editor).toContain('className="layout-colors"');
    expect(editor).toContain('type="color"');
    expect(editor).toContain('onChange({ color: event.target.value })');
  });

  it('画布上的文字按元素颜色与字号渲染', () => {
    expect(editor).toContain("color: gradient ? 'transparent' : element.color,");
    expect(editor).toContain('fontSize: `${textFontSize({');
  });

  it('阅读页与导出的 PDF 都使用文字颜色', () => {
    const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
    expect(reader).toContain("color: gradient ? 'transparent' : block.color ?? paper.ink");
    const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');
    expect(pdf).toContain('const textInk = tb.color ? hexToRgb(tb.color) : faceInk;');
  });

  it('色板按钮有可见的选中态', () => {
    expect(rule('.layout-color')).toMatch(/border-radius:\s*50%/);
    expect(rule('.layout-color.active')).toMatch(/box-shadow/);
  });
});

describe('影集排版：拖拽缩略框调整页序', () => {
  it('页缩略框可拖拽，落到目标页后重排', () => {
    expect(editor).toContain('draggable');
    expect(editor).toContain('pageDragIndex.current = index;');
    expect(editor).toContain('onDrop={() => reorderPage(pageDragIndex.current, index)}');
    const fn = sliceBetween(editor, 'const reorderPage =', 'const removePage');
    expect(fn).toContain('moveItem(layoutPages, from, to)');
    // 选中状态跟着原来那一页走，而不是停留在旧下标
    expect(fn).toContain('next.findIndex((page) => page.id === activeId)');
  });

  it('缩略框有抓取光标，提示可以拖动', () => {
    const body = rule('.layout-page-tab');
    expect(body).toMatch(/cursor:\s*grab/);
    expect(body).toMatch(/user-select:\s*none/);
  });
});

describe('影集排版：照片可以调大小', () => {
  it('选中的照片带一个可拖拽的缩放把手', () => {
    expect(editor).toContain('className="layout-resize"');
    expect(editor).toContain('onPointerDown={(event) => startResize(event, element)}');
    expect(editor).toContain('onPointerMove={(event) => onResizeMove(event, element)}');
    expect(editor).toContain(
      'scalePhotoBox(resize.box, resize.aspect, deltaW, deltaH, undefined, resize.pageRatio, true)',
    );
  });

  it('把手有明确的缩放光标和尺寸，不抢拖拽事件', () => {
    const body = rule('.layout-resize');
    expect(body).toMatch(/cursor:\s*nwse-resize/);
    expect(body).toMatch(/position:\s*absolute/);
    expect(body).toMatch(/touch-action:\s*none/);
  });
});

describe('影集：书名与版面文字', () => {
  it('新建流程去掉文字样式步骤，改为在排版与封面里调', () => {
    expect(editor).not.toContain('文字样式');
    expect(editor).toContain("const STEPS = ['选照片', '排顺序', '选风格', '配封面', '排版', '生成']");
    expect(editor).toContain('{step} / 6');
  });

  it('文字元素可以改字号与字体', () => {
    // 改字体走 applyFontFamily：有选区只改选中段，无选区才整块生效
    expect(editor).toContain('const applyFontFamily = (elementId: string, fontFamily: string) => {');
    expect(editor).toContain('fontRuns: boldRuns.length > 0 ? boldRuns : undefined');
    expect(editor).toContain('applyFontToRange(text, element.fontRuns, selection.start, selection.end, fontFamily)');
    expect(editor).toContain('updateElement(selectedElement.id, { fontSize: Number(event.target.value) })');
    expect(editor).toContain('TEXT_FONT_SIZE_MIN');
    expect(editor).toContain('TEXT_FONT_SIZE_MAX');
  });

  it('封面步骤不再提供书脊文字编辑，书脊字段只做数据保留', () => {
    expect(editor).not.toContain('<span>书脊文字</span>');
    expect(editor).not.toContain('spineTexts.map');
    expect(editor).not.toContain('addSpineText');
    expect(editor).not.toContain('SPINE_SLOT_LABELS');
    // 旧影集的书脊字段仍读入并原样回写，不因回退丢数据
    expect(editor).toContain('setSpineTexts(normalizeSpineTexts(album.spineTexts));');
  });

  it('保存影集时带上书脊文字', () => {
    expect(editor).toContain('spineTexts,');
  });
});

describe('内页纸张：深色纸张与横向浏览', () => {
  it('纸张列表包含多款深色纸，反向配浅色墨', () => {
    const block = sliceBetween(editor, 'const PAPER_CHOICES', 'export default function AlbumEditor');
    const dark = block.match(/background: '#(?:1|2|3)[0-9a-f]{5}', ink: '#[ef][0-9a-f]{5}'/gi) ?? [];
    expect(dark.length).toBeGreaterThanOrEqual(3);
    for (const label of ['墨夜纸', '深褐纸', '松墨纸', '玄青纸']) {
      expect(block).toContain(label);
    }
  });

  it('一行最多露出 8 种，其余用小而可拖动的横向滚动条查看', () => {
    const choices = rule('.paper-choices');
    expect(choices).toMatch(/grid-auto-flow:\s*column/);
    expect(choices).toMatch(/max-width:\s*calc\(8 \* 104px \+ 7 \* 10px\)/);
    expect(choices).toMatch(/overflow-x:\s*auto/);
    expect(choices).toMatch(/overscroll-behavior-x:\s*contain/);
    expect(choices).toMatch(/scrollbar-width:\s*thin/);
  });
});

describe('影集排版：照片库限高两行并可滚轮浏览', () => {
  it('照片库只占两行高度，不再把左栏撑到整页', () => {
    const picker = rule('.layout-photo-picker');
    // 三列两行：列宽由父级字段宽度算出，再留出内边距
    expect(picker).toMatch(/max-height:\s*calc\(2 \* \(\(100cqw - 16px\) \/ 3\) \+ 10px\)/);
    expect(picker).toMatch(/flex:\s*0 1 auto/);
    // cqw 查询的是祖先容器，容器类型挂在字段上
    expect(picker).not.toMatch(/container-type/);
    const field = rule('.layout-photo-field');
    expect(field).toMatch(/container-type:\s*inline-size/);
    expect(field).toMatch(/flex:\s*0 1 auto/);
    expect(field).not.toMatch(/flex:\s*1 1 auto/);
  });

  it('多出来的照片在区域内滚动，不带动整页或其他面板', () => {
    const picker = rule('.layout-photo-picker');
    expect(picker).toMatch(/overflow-y:\s*auto/);
    expect(picker).toMatch(/overscroll-behavior:\s*contain/);
    expect(picker).toMatch(/min-height:\s*0/);
    // 页面缩略图区也保留自己的滚动，不被照片库抢走高度
    expect(rule('.layout-pages')).toMatch(/overflow-y:\s*auto/);
  });
});
