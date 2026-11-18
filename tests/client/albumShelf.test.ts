import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHELF_LOOK,
  SHELF_STORAGE_KEY,
  SHELF_STYLES,
  SHELF_STYLE_IDS,
  loadShelfLook,
  normalizeShelfLook,
  normalizeShelfStyle,
  normalizeShelfTextures,
  saveShelfLook,
  shelfCssVars,
  shelfTextureUrl,
} from '../../src/shared/shelf.ts';
import type { ShelfLook } from '../../src/shared/shelf.ts';

const page = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

describe('书架外观：六种预设', () => {
  it('按书架的六种形态提供预设，且标签覆盖全部形态', () => {
    expect(SHELF_STYLE_IDS).toHaveLength(6);
    expect(Object.keys(SHELF_STYLES)).toHaveLength(6);
    const labels = SHELF_STYLE_IDS.map((id) => SHELF_STYLES[id].label);
    expect(labels).toEqual([
      '通用实木整墙',
      '日系原木',
      '复古深胡桃',
      '极简纯白',
      '悬浮壁挂',
      '嵌入式壁龛',
    ]);
    for (const id of SHELF_STYLE_IDS) {
      expect(SHELF_STYLES[id].id).toBe(id);
      expect(SHELF_STYLES[id].wall).toMatch(/^#[0-9a-f]{6}$/i);
      expect(SHELF_STYLES[id].wood).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('未知风格回落到默认值，不会把脏数据写进样式', () => {
    expect(normalizeShelfStyle('walnut')).toBe('walnut');
    expect(normalizeShelfStyle('unknown')).toBe(DEFAULT_SHELF_LOOK.style);
    expect(normalizeShelfStyle(42)).toBe(DEFAULT_SHELF_LOOK.style);
    expect(normalizeShelfLook(null)).toEqual(DEFAULT_SHELF_LOOK);
  });
});

describe('书架外观：纹理走可导入槽位', () => {
  it('没有导入纹理时不输出图片变量，由样式表用素色/程序化肌理占位', () => {
    const vars = shelfCssVars({ style: 'japandi', textures: {} });
    expect(vars['--shelf-wall']).toBe(SHELF_STYLES.japandi.wall);
    expect(vars['--shelf-wood']).toBe(SHELF_STYLES.japandi.wood);
    expect(vars['--shelf-wall-image']).toBeUndefined();
    expect(vars['--shelf-wood-image']).toBeUndefined();
  });

  it('导入照片后使用照片库缩略图作为对应槽位的贴图', () => {
    const vars = shelfCssVars({ style: 'walnut', textures: { wood: 'photo-1', wall: 'photo-2' } });
    expect(vars['--shelf-wood-image']).toContain(shelfTextureUrl('photo-1'));
    expect(vars['--shelf-wall-image']).toContain(shelfTextureUrl('photo-2'));
    expect(shelfTextureUrl('photo-1')).toBe('/media/thumb/photo-1/640');
  });

  it('非法贴图 id 被丢弃，只有合法字符串会保留', () => {
    expect(normalizeShelfTextures({ wood: 'ok-id_1', wall: 'bad id with spaces' })).toEqual({ wood: 'ok-id_1' });
    expect(normalizeShelfTextures({ wood: 123, wall: null })).toEqual({});
    expect(normalizeShelfTextures('nope')).toEqual({});
  });

  it('外观保存在本机，读回后仍是同一套风格与贴图', () => {
    const storage = memoryStorage();
    const look: ShelfLook = { style: 'niche', textures: { wall: 'wall-photo' } };
    saveShelfLook(storage, look);
    expect(JSON.parse(storage.data[SHELF_STORAGE_KEY])).toEqual(look);
    expect(loadShelfLook(storage)).toEqual(look);
    expect(loadShelfLook(memoryStorage({ [SHELF_STORAGE_KEY]: '{bad json' }))).toEqual(DEFAULT_SHELF_LOOK);
    expect(loadShelfLook(null)).toEqual(DEFAULT_SHELF_LOOK);
  });
});

describe('书架界面：切换外观不碰影集数据', () => {
  it('页面上有六种风格的切换入口与两个纹理槽位', () => {
    expect(page).toContain('SHELF_STYLE_IDS.map');
    expect(page).toContain('shelf-look-chips');
    expect(page).toContain("(['wood', 'wall'] as const)");
    expect(page).toContain("slot === 'wood' ? '木纹' : '墙面肌理'");
    expect(page).toContain('saveShelfLook');
    expect(page).toContain('shelfCssVars(look)');
    expect(page).toContain('className={`shelf style-${look.style}`}');
  });

  it('纹理选择复用照片库抽屉，不另造上传链路', () => {
    expect(page).toContain('openDrawer({');
    expect(page).toContain("mode: 'select'");
    expect(page).toContain('title: slot === \'wood\' ? \'选一张照片作为木纹贴图\'');
  });

  it('切换外观只更新本地状态，不调用影集写接口', () => {
    const appearance = page.slice(page.indexOf('const commitLook'), page.indexOf('const albums ='));
    expect(appearance).toContain('setLook');
    expect(appearance).not.toContain('api.updateAlbum');
    expect(appearance).not.toContain('api.createAlbum');
  });

  it('样式表由 CSS 变量驱动，并具备六种形态的差异', () => {
    expect(rule('.shelf')).toMatch(/var\(--shelf-wall/);
    expect(rule('.shelf-board')).toMatch(/var\(--shelf-wood[,)]/);
    expect(rule('.shelf-board')).toMatch(/var\(--shelf-wood-image/);
    for (const id of SHELF_STYLE_IDS) {
      expect(css).toContain(`.shelf.style-${id}`);
    }
    expect(rule('.shelf.style-niche')).toMatch(/inset/);
    expect(rule('.shelf.style-floating')).toMatch(/padding-top/);
  });
});
