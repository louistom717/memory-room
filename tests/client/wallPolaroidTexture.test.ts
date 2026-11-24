import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const wallPage = readFileSync(
  new URL('../../src/client/pages/WallPage.tsx', import.meta.url),
  'utf8',
);
const wallCss = readFileSync(new URL('../../src/client/styles/wall.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = wallCss.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`));
  return match ? match[1] : '';
}

describe('拍立得相纸质感', () => {
  it('右侧检查栏可选四种质感，选中立即写回并高亮', () => {
    expect(wallPage).toContain('相纸质感');
    expect(wallPage).toMatch(/WALL_POLAROID_TEXTURES\.map\(/);
    expect(wallPage).toMatch(/WALL_POLAROID_TEXTURE_LABELS\[texture\]/);
    expect(wallPage).toMatch(/paperTexture: texture/);
    expect(wallPage).toMatch(/aria-pressed=\{/);
    expect(wallPage).toMatch(/is-active/);
  });

  it('相纸按保存的质感渲染对应的 paper-* class', () => {
    expect(wallPage).toMatch(/const paperTexture = normalizePolaroidTexture\(item\.paperTexture\)/);
    expect(wallPage).toMatch(/wall-polaroid paper-\$\{paperTexture\}/);
  });

  it('哑光保持原有外观，其余质感只改相纸表面', () => {
    expect(rule('.wall-polaroid.paper-matte')).toMatch(/background:\s*#fdfcf6/);
    expect(rule('.wall-polaroid.paper-velvet')).toMatch(/background-color/);
    expect(rule('.wall-polaroid.paper-satin')).toMatch(/linear-gradient/);
    expect(rule('.wall-polaroid.paper-art')).toMatch(/repeating-linear-gradient/);
    // 照片画面与四边留白的规则不随质感变化
    expect(wallCss).toMatch(/\.wall-polaroid-photo\s*\{[^}]*position:\s*absolute/);
    expect(wallCss).toMatch(/\.wall-polaroid-photo img\s*\{[^}]*object-fit:\s*contain/);
  });

  it('质感按钮两列排布，当前项有选中态', () => {
    expect(rule('.wall-paper-textures')).toMatch(/grid-template-columns/);
    expect(rule('.wall-texture.is-active')).toMatch(/border-color/);
  });
});
