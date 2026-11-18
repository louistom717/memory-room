import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  FAVORITES_STORAGE_KEY,
  artworkMeta,
  favoriteId,
  isFavorite,
  loadFavorites,
  removeFavorite,
  saveFavorites,
  toggleFavorite,
} from '../../src/shared/artworkFavorites.ts';
import type { FavoriteArtwork } from '../../src/shared/artworkFavorites.ts';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from '../server/helpers.ts';

const page = readFileSync(new URL('../../src/client/pages/ExhibitionPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/exhibition.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

function sample(): FavoriteArtwork {
  return {
    id: favoriteId('hall-1', 'wall-1', 'item-1'),
    hallId: 'hall-1',
    hallName: '一号展厅',
    wallId: 'wall-1',
    wallName: '墙面 1',
    itemId: 'item-1',
    photoId: 'photo-1',
    title: '海边的下午',
    artist: '本人',
    year: '2024',
    description: '一次夏天的散步。',
    addedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('作品说明：缺失信息不编造', () => {
  it('手填信息优先，其次展签与原文件名', () => {
    expect(artworkMeta({ title: '海边的下午', artist: '本人', year: '2024', description: '夏天。', label: '展签' })).toEqual({
      title: '海边的下午',
      artist: '本人',
      year: '2024',
      description: '夏天。',
    });
    expect(artworkMeta({ label: '2024 年夏，青岛' })).toMatchObject({
      title: '2024 年夏，青岛',
      artist: '—',
      year: '—',
    });
    expect(artworkMeta({}, 'IMG_0042.jpg').title).toBe('IMG_0042.jpg');
    expect(artworkMeta({}).title).toBe('未命名作品');
    expect(artworkMeta({}).description).toBe('这件作品还没有写下说明。');
  });
});

describe('收藏：加入、取消与定位', () => {
  it('收藏 id 由展厅、墙面、作品三部分组成，换墙不会串号', () => {
    expect(favoriteId('hall', 'wall-a', 'item')).not.toBe(favoriteId('hall', 'wall-b', 'item'));
    expect(favoriteId('hall', 'wall-a', 'item')).toBe('hall:wall-a:item');
  });

  it('第一次点击加入，再点一次取消，不会出现重复收藏', () => {
    const entry = sample();
    const added = toggleFavorite([], entry);
    expect(added.added).toBe(true);
    expect(added.list).toHaveLength(1);
    expect(isFavorite(added.list, entry.id)).toBe(true);

    const removed = toggleFavorite(added.list, entry);
    expect(removed.added).toBe(false);
    expect(removed.list).toEqual([]);

    const readded = toggleFavorite(removed.list, entry);
    expect(readded.list).toHaveLength(1);
  });

  it('按 id 移除收藏，其余作品保留', () => {
    const first = sample();
    const second = { ...sample(), id: favoriteId('hall-1', 'wall-1', 'item-2'), itemId: 'item-2' };
    const left = removeFavorite([first, second], first.id);
    expect(left.map((entry) => entry.itemId)).toEqual(['item-2']);
  });

  it('浏览器存储不可用时静默回退为空列表，不影响页面渲染', () => {
    expect(loadFavorites()).toEqual([]);
    expect(() => saveFavorites([sample()])).not.toThrow();
    expect(FAVORITES_STORAGE_KEY).toBe('memory.artwork-favorites');
  });
});

describe('展品交互：全屏查看与作品说明', () => {
  it('点画作开全屏，点空白或关闭按钮返回', () => {
    expect(page).toContain('<div className="ex-spotlight" onClick={closeSpotlight}>');
    expect(page).toContain('aria-label="关闭" onClick={closeSpotlight}');
    expect(page).toContain('<div className="ex-spotlight-inner" onClick={(event) => event.stopPropagation()}>');
    expect(rule('.ex-spotlight')).toMatch(/position:\s*fixed/);
    expect(rule('.ex-spotlight')).toMatch(/inset:\s*0/);
  });

  it('作品说明面板展示名称、作者、年代与介绍', () => {
    const start = page.indexOf('<div className="ex-art-info">');
    const info = page.slice(start, start + 1500);
    expect(info).toContain('{spotlightMeta.title}');
    expect(info).toContain('{spotlightMeta.artist}');
    expect(info).toContain('{spotlightMeta.year}');
    expect(info).toContain('{spotlightMeta.description}');
    expect(info).toContain('<dt>作者</dt>');
    expect(info).toContain('<dt>年代</dt>');
    expect(rule('.ex-art-info')).toMatch(/background:\s*rgba\(255,\s*255,\s*255,\s*0\.82\)/);
    expect(rule('.ex-art-info')).toMatch(/border-radius:\s*18px/);
    expect(rule('.ex-art-info')).toMatch(/backdrop-filter/);
  });

  it('编辑时能填写作品说明，参观时才有内容可展示', () => {
    expect(page).toContain('作品名');
    expect(page).toContain('作品介绍');
    expect(page).toContain("updateSelected({ title: event.target.value })");
    expect(page).toContain("updateSelected({ artist: event.target.value })");
    expect(page).toContain("updateSelected({ year: event.target.value })");
    expect(page).toContain("updateSelected({ description: event.target.value })");
  });
});

describe('收藏：按钮与统一查看入口', () => {
  it('全屏里有收藏按钮，状态与收藏夹同步', () => {
    expect(page).toContain('const spotlightFavorited = spotlightFavId ? isFavorite(favorites, spotlightFavId) : false;');
    expect(page).toContain('const result = toggleFavorite(favorites, entry);');
    expect(page).toContain('saveFavorites(next);');
    expect(page).toContain('aria-pressed={spotlightFavorited}');
    expect(page).toContain('{spotlightFavorited ? \'已收藏\' : \'收藏\'}');
    expect(rule('.ex-fav-btn.is-on')).toMatch(/background:\s*rgba\(255,\s*255,\s*255,\s*0\.9\)/);
  });

  it('展厅总览里有「我的收藏」，可点开查看并直接取消', () => {
    expect(page).toContain('<p className="eyebrow">我的收藏</p>');
    expect(page).toContain('className="ex-fav-grid"');
    expect(page).toContain('onClick={() => setFavViewId(entry.id)}');
    expect(page).toContain('commitFavorites(removeFavorite(favorites, entry.id))');
    expect(page).toContain('{favView.description}');
    expect(rule('.ex-fav-grid')).toMatch(/grid-template-columns/);
  });
});

describe('作品说明：数据落到展厅作品上', () => {
  let dataDir: string;
  let server: TestServer;
  let photoId: string;
  let hallId: string;
  let wallId: string;

  beforeAll(async () => {
    dataDir = await tempDir('memory-artwork-');
    server = await startServer(dataDir);
    photoId = (await importOne(server.app, 'artwork.jpg', '#223344')).id;
    const hall = await server.app.inject({
      method: 'POST',
      url: '/api/exhibitions',
      payload: { name: '作品说明厅' },
    });
    hallId = hall.json().id;
    wallId = hall.json().walls[0].id;
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('保存作品时保留名称、作者、年代与介绍', async () => {
    const saved = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}/walls/${wallId}`,
      payload: {
        items: [
          {
            id: 'art-1',
            photoId,
            frame: 'black',
            x: 0.3,
            y: 0.3,
            scale: 0.26,
            label: '海边的下午',
            z: 1,
            title: '海边的下午',
            artist: '本人',
            year: '2024',
            description: '一次夏天的散步。',
          },
        ],
      },
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const item = saved.json().walls[0].items[0];
    expect(item).toMatchObject({
      title: '海边的下午',
      artist: '本人',
      year: '2024',
      description: '一次夏天的散步。',
    });

    const reloaded = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    expect(reloaded.json().walls[0].items[0].description).toBe('一次夏天的散步。');
  });

  it('空白说明按未填处理，超长介绍截断到 400 字', async () => {
    const saved = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}/walls/${wallId}`,
      payload: {
        items: [
          {
            id: 'art-2',
            photoId,
            frame: 'black',
            x: 0.4,
            y: 0.4,
            scale: 0.26,
            label: '',
            z: 1,
            title: '   ',
            artist: '',
            year: ' 2025 ',
            description: '字'.repeat(520),
          },
        ],
      },
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const item = saved.json().walls[0].items[0];
    expect(item.title).toBeUndefined();
    expect(item.artist).toBeUndefined();
    expect(item.year).toBe('2025');
    expect(item.description).toHaveLength(400);
  });
});
