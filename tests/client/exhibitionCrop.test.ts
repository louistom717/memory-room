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

describe('参观模式：键盘切换墙面', () => {
  const page = readFileSync(new URL('../../src/client/pages/ExhibitionPage.tsx', import.meta.url), 'utf8');

  it('左右方向键在参观模式切换上一面/下一面墙', () => {
    expect(page).toContain("mode === 'visit' && hall && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')");
    expect(page).toContain("stepWallIndex(safeWallIndex, event.key === 'ArrowRight' ? 1 : -1, hall.walls.length)");
    expect(page).toContain('void switchWall(next)');
  });

  it('界面上提示可以用方向键切墙', () => {
    expect(page).toContain('← → 切换墙面');
    expect(rule('.ex-visit-hint')).toMatch(/font-size/);
  });
});

describe('展厅：墙面排序与删除', () => {
  const page = readFileSync(new URL('../../src/client/pages/ExhibitionPage.tsx', import.meta.url), 'utf8');

  it('墙面标签可拖拽排序，重排后仍停留在原来那面墙', () => {
    expect(page).toContain('onDrop={() => void reorderWalls(wallDragIndex.current, index)}');
    expect(page).toContain('api.reorderExhibitionWalls(hall.id, nextOrder)');
    expect(page).toContain('saved.walls.findIndex((entry) => entry.id === activeId)');
  });

  it('右键墙面弹出删除选项，删除前有确认', () => {
    expect(page).toContain('onContextMenu={(event) => {');
    expect(page).toContain('setWallMenu({ x: event.clientX, y: event.clientY, wallId: entry.id })');
    expect(page).toContain('删除这面墙');
    expect(page).toContain('window.confirm(`删除「${target.name}」？');
  });

  it('只剩一面墙时不发删除请求', () => {
    const fn = page.slice(page.indexOf('const deleteWall ='), page.indexOf('const reorderWalls ='));
    expect(fn).toContain('hall.walls.length <= 1');
    expect(fn).toContain("toast('至少保留一面墙', 'error')");
  });

  it('菜单和墙面标签有对应的交互样式', () => {
    expect(rule('.ex-context-menu')).toMatch(/position:\s*fixed/);
    expect(rule('.ex-wall-tab')).toMatch(/cursor:\s*grab/);
  });
});

describe('布展模式：展签可拖拽、字号可调', () => {
  const page = readFileSync(new URL('../../src/client/pages/ExhibitionPage.tsx', import.meta.url), 'utf8');

  it('展签从画框里拆出来，按墙面坐标单独定位', () => {
    expect(page).not.toContain('<figcaption>');
    expect(page).toContain('labelPoint(item, aspect)');
    expect(page).toContain("className={`ex-label ${mode === 'edit' ? 'is-editable' : ''}`}");
  });

  it('展签拖动写回 labelX/labelY，松手自动保存', () => {
    const fn = page.slice(page.indexOf('const beginLabelDrag ='), page.indexOf('const onWallClick ='));
    expect(fn).toContain('labelX: x, labelY: y');
    expect(fn).toContain('queueSave(itemsRef.current)');
    expect(fn).toContain('clampCoordinate(origin.x + (moveEvent.clientX - startX) / rect.width)');
  });

  it('右侧栏提供展签字号拖动条', () => {
    expect(page).toContain('展签字号');
    expect(page).toContain('updateSelected({ labelSize: Number(event.target.value) })');
  });

  it('展签在布展模式可拖，参观模式不拦截点击', () => {
    expect(rule('.ex-label')).toMatch(/pointer-events:\s*none/);
    expect(rule('.ex-label.is-editable')).toMatch(/pointer-events:\s*auto/);
    expect(rule('.ex-label.is-editable')).toMatch(/cursor:\s*grab/);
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
