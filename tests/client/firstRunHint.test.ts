import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = readFileSync(new URL('../../src/client/App.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');

describe('首次打开提示：位置、只出现一次、不改变原有交互', () => {
  it('提示文字在顶栏名字与重命名按钮的右侧', () => {
    const hintIndex = app.indexOf('←把光标放到这里来试试');
    expect(hintIndex).toBeGreaterThan(app.indexOf('className="topbar-name"'));
    expect(hintIndex).toBeGreaterThan(app.indexOf('className="rename-btn"'));
    expect(hintIndex).toBeLessThan(app.indexOf('className="topbar-actions"'));
  });

  it('只有后端标记为未展示时才出现，并立刻回写标记', () => {
    expect(app).toContain('app.ui.toolbarHintSeen !== false');
    expect(app).toContain('setShowNameHint(true)');
    expect(app).toContain('markToolbarHintSeen()');
    expect(app).toContain('showNameHint &&');
  });

  it('提示层不拦截鼠标，不影响该区域原有交互', () => {
    expect(css).toMatch(/\.topbar-hint\s*\{[^}]*pointer-events:\s*none/s);
    expect(css).toMatch(/\.topbar-hint\s*\{[^}]*user-select:\s*none/s);
  });
});
