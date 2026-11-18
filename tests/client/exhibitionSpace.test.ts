import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EXHIBITION_SPACES,
  EXHIBITION_SPACE_IDS,
  normalizeExhibitionSpace,
  normalizeSpaceTextures,
  spaceCssVars,
} from '../../src/shared/exhibitionSpace.ts';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from '../server/helpers.ts';

const page = readFileSync(new URL('../../src/client/pages/ExhibitionPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/exhibition.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('展厅空间：五种预设', () => {
  it('覆盖提示词里的五种空间形态，且各自有结构差异', () => {
    expect(EXHIBITION_SPACE_IDS).toHaveLength(5);
    expect(Object.keys(EXHIBITION_SPACES)).toHaveLength(5);
    expect(EXHIBITION_SPACE_IDS.map((id) => EXHIBITION_SPACES[id].label)).toEqual([
      '通用标准展厅',
      '前言主题墙',
      '天窗主展厅',
      'L 型转角',
      '沉浸式长廊',
    ]);
    expect(EXHIBITION_SPACE_IDS.map((id) => EXHIBITION_SPACES[id].structure)).toEqual([
      'flat',
      'preface',
      'skylight',
      'corner',
      'corridor',
    ]);
    for (const id of EXHIBITION_SPACE_IDS) {
      expect(EXHIBITION_SPACES[id].id).toBe(id);
      expect(EXHIBITION_SPACES[id].wall).toMatch(/^#[0-9a-f]{6}$/i);
      expect(EXHIBITION_SPACES[id].floor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(EXHIBITION_SPACES[id].description.length).toBeGreaterThan(8);
    }
  });

  it('未知空间回落到标准展厅，不会渲染出空白场景', () => {
    expect(normalizeExhibitionSpace('corridor')).toBe('corridor');
    expect(normalizeExhibitionSpace('palace')).toBe('standard');
    expect(normalizeExhibitionSpace(undefined)).toBe('standard');
    expect(normalizeExhibitionSpace(7)).toBe('standard');
  });
});

describe('展厅空间：贴图是可导入槽位', () => {
  it('未导入贴图时只输出素色变量，由样式表用程序化光影占位', () => {
    const vars = spaceCssVars('skylight', {});
    expect(vars['--ex-wall-color']).toBe(EXHIBITION_SPACES.skylight.wall);
    expect(vars['--ex-floor-color']).toBe(EXHIBITION_SPACES.skylight.floor);
    expect(vars['--ex-light-color']).toBe(EXHIBITION_SPACES.skylight.light);
    expect(vars['--ex-wall-image']).toBeUndefined();
    expect(vars['--ex-floor-image']).toBeUndefined();
    expect(vars['--ex-sky-image']).toBeUndefined();
  });

  it('导入照片后墙面、地面、天光各自引用照片库缩略图', () => {
    const vars = spaceCssVars('preface', { wall: 'wall-1', floor: 'floor-2', sky: 'sky-3' });
    expect(vars['--ex-wall-image']).toBe('url("/media/thumb/wall-1/640")');
    expect(vars['--ex-floor-image']).toBe('url("/media/thumb/floor-2/640")');
    expect(vars['--ex-sky-image']).toBe('url("/media/thumb/sky-3/640")');
  });

  it('非法贴图 id 会被丢弃，不写进 CSS 变量', () => {
    expect(normalizeSpaceTextures({ wall: 'ok-id_1', floor: 'bad id', sky: 42 })).toEqual({ wall: 'ok-id_1' });
    expect(normalizeSpaceTextures(null)).toEqual({});
    expect(normalizeSpaceTextures('nope')).toEqual({});
  });
});

describe('展厅页面：空间与材质入口', () => {
  it('创建展厅时先选空间，再按所选空间创建', () => {
    const modal = page.slice(page.indexOf('const createModal'), page.indexOf('// 展厅总览'));
    expect(modal).toContain('EXHIBITION_SPACE_IDS.map');
    expect(modal).toContain('EXHIBITION_SPACES[id].label');
    expect(modal).toContain('setCreateSpace(id)');
    expect(page).toContain('api.createExhibition(name, createSpace)');
  });

  it('切换空间只调用展厅更新接口，不改动墙面作品', () => {
    const change = page.slice(page.indexOf('const changeSpace'), page.indexOf('const pickSpaceTexture'));
    expect(change).toContain('api.updateExhibition(hall.id, { space })');
    expect(change).not.toContain('saveExhibitionWall');
    expect(change).not.toContain('items:');
  });

  it('三个材质槽位复用照片库抽屉，可导入也可恢复程序化肌理', () => {
    const pick = page.slice(page.indexOf('const pickSpaceTexture'), page.indexOf('const clearSpaceTexture'));
    expect(pick).toContain('openDrawer({');
    expect(pick).toContain("mode: 'select'");
    expect(pick).toContain('textures: { ...hall.textures, [slot]: photo.id }');
    const clear = page.slice(page.indexOf('const clearSpaceTexture'), page.indexOf('const addWall'));
    expect(clear).toContain('delete next[slot]');
    expect(clear).toContain('api.updateExhibition(hall.id, { textures: next })');
    expect(page).toContain("['wall', '墙面肌理']");
    expect(page).toContain("['floor', '地面材质']");
    expect(page).toContain("['sky', '天光贴图']");
  });

  it('五种空间各自渲染代码结构件，并把空间变量挂到画面上', () => {
    expect(page).toContain('className="ex-standard-rail"');
    expect(page).toContain('className="ex-preface-body"');
    expect(page).toContain('className="ex-skylight-panel"');
    expect(page).toContain('className="ex-corner-wing is-left"');
    expect(page).toContain('className="ex-corridor-side is-right"');
    expect(page).toContain('className="ex-floor"');
    expect(page).toContain('className={`ex-stage space-${spaceId}`} style={sceneStyle}');
    expect(page).toContain('className={`ex-card space-${spaceId}`}');
  });

  it('样式表由变量驱动墙、地面、天光与空间构件', () => {
    expect(rule('.ex-wall')).toMatch(/var\(--ex-wall-color/);
    expect(rule('.ex-wall')).toMatch(/var\(--ex-wall-image/);
    expect(rule('.ex-card-wall')).toMatch(/var\(--ex-wall-image/);
    expect(rule('.ex-decor .ex-floor')).toMatch(/var\(--ex-floor-color/);
    expect(rule('.ex-decor .ex-floor')).toMatch(/var\(--ex-floor-image/);
    expect(rule('.ex-skylight-panel')).toMatch(/var\(--ex-sky-image/);
    expect(rule('.ex-decor')).toMatch(/pointer-events:\s*none/);
    expect(rule('.ex-space-chip.is-active')).toMatch(/box-shadow/);
    expect(css).toContain('.ex-modal-backdrop');
  });
});

describe('展厅空间：接口持久化', () => {
  let dataDir: string;
  let server: TestServer;
  let photoId: string;
  let hallId: string;

  beforeAll(async () => {
    dataDir = await tempDir('memory-space-');
    server = await startServer(dataDir);
    photoId = (await importOne(server.app, 'space-texture.jpg', '#556677')).id;
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('新建展厅时可以指定空间类型', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/exhibitions',
      payload: { name: '天窗厅', space: 'skylight' },
    });
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json().space).toBe('skylight');
    expect(created.json().textures).toEqual({});
    hallId = created.json().id;

    const unknown = await server.app.inject({
      method: 'POST',
      url: '/api/exhibitions',
      payload: { name: '瞎写的空间', space: 'castle' },
    });
    expect(unknown.json().space).toBe('standard');
  });

  it('切换空间不会改动已有墙面和作品', async () => {
    const hall = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    const wallId = hall.json().walls[0].id;
    const saved = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}/walls/${wallId}`,
      payload: {
        items: [
          {
            id: 'stay',
            photoId,
            frame: 'black',
            x: 0.3,
            y: 0.3,
            scale: 0.26,
            label: '',
            z: 1,
          },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);

    const changed = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}`,
      payload: { space: 'corner' },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().space).toBe('corner');
    expect(changed.json().walls[0].items.map((item: { id: string }) => item.id)).toEqual(['stay']);

    const reloaded = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    expect(reloaded.json().space).toBe('corner');
  });

  it('墙面、地面、天光贴图分别保存，清空后回到素色', async () => {
    const wallSet = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}`,
      payload: { textures: { wall: photoId } },
    });
    expect(wallSet.json().textures).toEqual({ wall: photoId });

    const allSet = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}`,
      payload: { textures: { wall: photoId, floor: photoId, sky: photoId } },
    });
    expect(allSet.json().textures).toEqual({ wall: photoId, floor: photoId, sky: photoId });

    const cleaned = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}`,
      payload: { textures: {} },
    });
    expect(cleaned.json().textures).toEqual({});

    const dirty = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}`,
      payload: { textures: { wall: 'bad id', floor: 5 } },
    });
    expect(dirty.json().textures).toEqual({});
  });
});
