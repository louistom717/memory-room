import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = readFileSync(new URL('../../src/client/App.tsx', import.meta.url), 'utf8');
const home = readFileSync(new URL('../../src/client/pages/HomePage.tsx', import.meta.url), 'utf8');
const exhibitionPage = new URL('../../src/client/pages/ExhibitionPage.tsx', import.meta.url);

describe('个人作品展：App 内不可达', () => {
  it('首页不再有作品展入口', () => {
    expect(home).not.toContain('个人作品展');
    expect(home).not.toContain('to="/exhibition"');
    expect(home).not.toContain('entry-exhibition');
  });

  it('路由里没有 /exhibition，访问会落到首页', () => {
    expect(app).not.toContain('ExhibitionPage');
    expect(app).not.toContain('path="/exhibition"');
    expect(app).toContain('path="*" element={<HomePage />}');
  });

  it('代码文件仍保留在仓库，只是不再被加载', () => {
    expect(existsSync(exhibitionPage)).toBe(true);
    expect(app).not.toContain('exhibition.css');
  });

  it('收藏夹一并撤掉，启动时清掉浏览器里遗留的收藏', () => {
    expect(app).toContain("window.localStorage.removeItem('memory.artwork-favorites')");
    expect(app).not.toContain('artworkFavorites');
  });
});
