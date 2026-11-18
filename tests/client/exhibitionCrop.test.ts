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
