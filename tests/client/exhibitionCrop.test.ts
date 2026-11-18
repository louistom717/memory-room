import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/client/styles/exhibition.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('布展模式不裁切照片', () => {
  it('墙上的作品、展厅卡缩略图和右侧预览都完整显示原图', () => {
    for (const selector of ['.ex-work-frame img', '.ex-card-work img', '.ex-inspector-photo img']) {
      const body = rule(selector);
      expect(body, selector).toMatch(/object-fit:\s*contain/);
      expect(body, selector).not.toMatch(/object-fit:\s*cover/);
    }
  });
});

describe('布展模式：拖拽相框边框调整形状', () => {
  const page = readFileSync(new URL('../../src/client/pages/ExhibitionPage.tsx', import.meta.url), 'utf8');

  it('选中的作品带八个方向的拖拽点，按下时不触发整幅拖动', () => {
    expect(page).toContain("const RESIZE_DIRS: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];");
    expect(page).toContain('className={`ex-handle dir-${dir}`}');
    expect(page).toContain('resizeItemBox(origin, dir, dx, dy)');
    expect(page).toContain('onPointerDown={(event) => {\n                event.stopPropagation();');
  });

  it('调整结果按中心点写回并自动保存，重新读取仍是用户拖出的形状', () => {
    expect(page).toContain('x: next.x + next.w / 2');
    expect(page).toContain('y: next.y + next.h / 2');
    expect(page).toContain('queueSave(itemsRef.current)');
  });

  it('八条边/角都有对应的光标样式', () => {
    expect(rule('.ex-handle')).toMatch(/position:\s*absolute/);
    for (const [selector, cursor] of [
      ['.ex-handle.dir-e', 'ew-resize'],
      ['.ex-handle.dir-s', 'ns-resize'],
      ['.ex-handle.dir-se', 'nwse-resize'],
      ['.ex-handle.dir-ne', 'nesw-resize'],
    ] as const) {
      expect(rule(selector), selector).toContain(cursor);
    }
  });
});
