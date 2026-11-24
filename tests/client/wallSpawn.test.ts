import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const wallPage = readFileSync(
  new URL('../../src/client/pages/WallPage.tsx', import.meta.url),
  'utf8',
);

describe('新贴内容落在当前视口中心', () => {
  it('便签、拍立得、贴纸、文本框共用落点：先读画布尺寸与当前视图再换算', () => {
    expect(wallPage).toMatch(
      /wallViewportCenter\(viewRef\.current,\s*rect\?\.width \?\? 0,\s*rect\?\.height \?\? 0\)/,
    );
    expect(wallPage).toMatch(/nextWallPlacement\(itemsRef\.current, WALL_DEFAULT_SCALE, center\)/);
    // 不再用固定的默认格位作为落点
    expect(wallPage).not.toMatch(/nextWallPlacement\(itemsRef\.current\)/);
  });

  it('工具栏图形用这次点击/拖动的位置落点，不会固定回原点', () => {
    // 点一下放默认大小时坐标来自 start；拖动绘制时取包围盒中心
    expect(wallPage).toMatch(
      /x: normalizeWallPoint\(dragged \? \(box\.minX \+ box\.maxX\) \/ 2 : start\.x\)/,
    );
    expect(wallPage).toMatch(
      /y: normalizeWallPoint\(dragged \? \(box\.minY \+ box\.maxY\) \/ 2 : start\.y\)/,
    );
  });
});
