import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  COVER_PRESETS,
  COVER_PRESET_IDS,
  coverTexts,
  normalizeCoverPreset,
} from '../../src/shared/coverPresets.ts';
import { cleanupDir, startServer, tempDir, type TestServer } from '../server/helpers.ts';

const component = readFileSync(new URL('../../src/client/components/AlbumCover.tsx', import.meta.url), 'utf8');
const wash = readFileSync(new URL('../../src/client/components/CoverWash.tsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('封面版式：五套杂志预设', () => {
  it('提供旅行地理、极简文艺、现代生活、黑白纪实与轻学术', () => {
    expect(COVER_PRESET_IDS).toEqual(['travel', 'minimal', 'lifestyle', 'bw', 'academic']);
    expect(COVER_PRESET_IDS.map((id) => COVER_PRESETS[id].label)).toEqual([
      '经典旅行地理',
      '极简文艺摄影集',
      '现代生活方式',
      '黑白人文纪实',
      '轻学术人文',
    ]);
    for (const id of COVER_PRESET_IDS) {
      expect(COVER_PRESETS[id].placeholder).toContain('待选择');
      expect(COVER_PRESETS[id].description.length).toBeGreaterThan(8);
    }
  });

  it('旧版式迁移到新五套，未知值回到默认旅行地理', () => {
    expect(normalizeCoverPreset('travel')).toBe('travel');
    expect(normalizeCoverPreset('minimal')).toBe('minimal');
    expect(normalizeCoverPreset('classic')).toBe('travel');
    expect(normalizeCoverPreset('fashion')).toBe('lifestyle');
    expect(normalizeCoverPreset('home')).toBe('minimal');
    expect(normalizeCoverPreset('street')).toBe('bw');
    expect(normalizeCoverPreset('unknown')).toBe('travel');
    expect(normalizeCoverPreset(undefined)).toBe('travel');
  });

  it('每个版式都有刊名、主标题与栏目说明的文字层级', () => {
    for (const id of COVER_PRESET_IDS) {
      const texts = coverTexts(id, '八月在海边', 12);
      expect(texts.masthead.length).toBeGreaterThan(0);
      expect(texts.kicker.length).toBeGreaterThan(0);
      expect(texts.title).toBe('八月在海边');
      expect(texts.columns).toHaveLength(2);
      expect(texts.columns[1]).toContain('12');
      expect(texts.credit.length).toBeGreaterThan(0);
    }
    expect(coverTexts('minimal', '').title).toBe('未命名影集');
  });

  it('主体画面使用用户照片，没有照片时只显示占位', () => {
    expect(component).toContain('{photoId ? (');
    expect(component).toContain('/media/thumb/${photoId}/${photoSize}');
    expect(component).toContain('cover-placeholder');
    expect(component).toContain('cover-masthead');
    expect(component).toContain('cover-main-title');
    expect(component).toContain('cover-columns');
    expect(component).not.toContain('unsplash');
  });

  it('封面文字框独立渲染，内容、字体、字号与位置都来自影集数据', () => {
    expect(component).toContain('textBlocks?: AlbumTextBlock[]');
    expect(component).toContain('textBlocks!.map((block) => {');
    expect(component).toContain('className={`cover-text ${block.role ?? \'body\'}`}');
    expect(component).toContain('left: `${block.x * 100}%`');
    expect(component).toContain('fontSize: `${textFontSize(block)}cqw`');
    expect(component).toContain("color: gradient ? 'transparent' : block.color");
    expect(css).toMatch(/\.album-cover-art \.cover-text \{[^}]*position: absolute/s);
  });

  it('编辑器可切换五套版式并随影集保存，阅读器按版式渲染封面', () => {
    expect(editor).toContain('COVER_PRESET_IDS.map');
    expect(editor).toContain('setCoverPreset(presetId)');
    expect(editor).toContain('coverPreset,');
    expect(reader).toContain('<AlbumCover');
    expect(reader).toContain('textBlocks={page.textBlocks}');
    expect(reader).not.toContain("!== 'classic'");
  });

  it('封面画幅是 2:3 竖版，五套版式各有独立层级', () => {
    expect(css).toContain('.album-cover-art');
    expect(css).toMatch(/\.album-cover-art \{[^}]*aspect-ratio: 2 \/ 3/s);
    for (const id of COVER_PRESET_IDS) {
      expect(css).toContain(`.cover-${id} .cover-placeholder`);
      expect(css).toContain(`.cover-${id} .cover-masthead`);
      expect(css).toContain(`.cover-${id} .cover-main-title`);
    }
    expect(css).toMatch(
      /\.cover-travel \.cover-masthead \{[^}]*font-size: calc\(11\.4cqw \* var\(--app-text-scale, 1\)\)/s,
    );
    // 轻学术封面：上纹理与下图版之间是一段渐变，不再在 50% 处硬切
    const academicWash = css.match(/\.cover-academic \.cover-wash \{([^}]*)\}/s)?.[1] ?? '';
    expect(academicWash).toContain('var(--cover-lower, #2c3444) 64%');
    expect(academicWash).toContain('color-mix');
    expect(academicWash).not.toMatch(/#2c3444 50%/);
    expect(css).toMatch(/\.cover-academic::after \{[^}]*mask-image:\s*linear-gradient/s);
    expect(css).toMatch(/\.cover-bw::after \{[^}]*repeating-linear-gradient/s);
  });
});

describe('封面版式：编辑器与成品共用同一套效果图层', () => {
  it('渐变叠加层只定义一个组件，编辑画布与成品封面都引用它', () => {
    expect(wash).toContain('className="cover-wash"');
    expect(component).toContain("import CoverWash from './CoverWash.tsx'");
    expect(component).toContain('<CoverWash />');
    expect(component).not.toContain('<span className="cover-wash"');
    expect(editor).toContain("import CoverWash from '../components/CoverWash.tsx'");
    expect(editor).toContain('{layoutPageIndex === 0 && <CoverWash />}');
  });

  it('效果数值只在 CSS 里写一次，编辑画布不依赖封面容器也能命中', () => {
    // 基础渐变不再限定 .album-cover-art 祖先，封面页画布同样生效
    expect(css).toMatch(/\.cover-wash \{/);
    expect(css).not.toMatch(/\.album-cover-art \.cover-wash \{/);
    for (const id of COVER_PRESET_IDS) {
      expect(css).toContain(`.cover-${id} .cover-wash`);
    }
  });

  it('编辑画布封面页使用与阅读页相同的底色和图层顺序', () => {
    expect(editor).toContain('cover-page cover-${normalizeCoverPreset(coverPreset)}');
    expect(editor).toContain('resolvedCoverColors.base');
    expect(editor).toContain('resolveCoverRegionColors');
    expect(css).toMatch(/\.album-cover-art \{[\s\S]*?container-type: inline-size/);
    // 照片 0 < 渐变 1 < 纹理 2 < 文字 3，与 AlbumCover 的层级一致
    expect(css).toMatch(/\.cover-wash \{[\s\S]*?z-index: 1/);
    expect(css).toMatch(/\.layout-canvas\.cover-page \.layout-el\.photo \{[^}]*z-index: 0/);
    expect(css).toMatch(/\.layout-canvas\.cover-page \.layout-el\.text \{[^}]*z-index: 3/);
  });
});

describe('封面主题色：多区域调色只作用于当前版式', () => {
  it('AlbumCover 通过 CSS 变量接收主题色，样式与版式互不覆盖', () => {
    expect(component).toContain('themeColor?: string | null;');
    expect(component).toContain('themeColors?: Record<string, string> | null;');
    expect(component).toContain("'--cover-tone': tint.base ?? themeColor");
    expect(component).toContain("'--cover-band': tint.band");
    expect(component).toContain("'--cover-lower': tint.lower");
    expect(component).toContain('coverTintRegions(preset)');
    expect(css).toMatch(/\.album-cover-art \{[^}]*--cover-tone:\s*#[0-9a-f]{6}/s);
    expect(css).toMatch(/\.album-cover-art \{[^}]*background:\s*var\(--cover-tone\)/s);
    for (const id of COVER_PRESET_IDS) {
      expect(css).toMatch(new RegExp(`\\.cover-${id} \\{[^}]*--cover-tone:`, 's'));
    }
    expect(css).toMatch(/\.cover-travel \.cover-subject \{[^}]*background:\s*var\(--cover-tone\)/s);
  });

  it('第二块颜色的区域使用独立 CSS 变量，改一区不影响另一区', () => {
    expect(css).toMatch(/\.cover-travel::after \{[^}]*background:\s*var\(--cover-band/s);
    expect(css).toMatch(/\.cover-lifestyle::before \{[^}]*background:\s*var\(--cover-band/s);
    const academicWash = css.match(/\.cover-academic \.cover-wash \{([^}]*)\}/s)?.[1] ?? '';
    expect(academicWash).toContain('var(--cover-lower, #2c3444)');
  });

  it('配封面步骤先选区域再调色，主预览与版式缩略图互不影响', () => {
    const tone = editor.indexOf('封面主题色');
    const preset = editor.indexOf('<span>封面版式</span>');
    const paper = editor.indexOf('<span>内页纸张</span>');
    expect(preset).toBeGreaterThan(-1);
    expect(tone).toBeGreaterThan(preset);
    expect(tone).toBeLessThan(paper);
    const block = editor.slice(tone, paper);
    expect(block).toContain('coverRegions.map');
    expect(block).toContain('setCoverRegion(region.id)');
    expect(block).toContain('<ColorPicker');
    expect(block).toContain('value={activeRegionColor}');
    expect(block).toContain('onChange={setRegionColor}');
    expect(block).toContain('恢复该区域默认');
    expect(block).toContain('其他版式的缩略图保持各自预设颜色');
    expect(editor).toContain('coverColors,');
    // 版式缩略图不接收任何主题色，只有当前版式的主预览跟着变色
    const thumbs = editor.slice(preset, tone);
    expect(thumbs).toContain('className="cover-preset-thumb"');
    expect(thumbs).not.toContain('themeColor');
  });

  it('阅读页、书架与 PDF 与编辑预览使用同一套颜色', () => {
    expect(reader).toContain('themeColors={resolveCoverRegionColors(album)}');
    const shelf = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');
    expect(shelf).toContain('themeColors={resolveCoverRegionColors(album)}');
    const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');
    expect(pdf).toContain('resolveCoverTone(album)');
    expect(editor).toContain('themeColors={resolvedCoverColors}');
  });
});

describe('封面版式：写入接口', () => {
  let dir: string;
  let server: TestServer;

  beforeEach(async () => {
    dir = await tempDir('memory-cover-');
    server = await startServer(dir);
  });

  afterEach(async () => {
    await server.close();
    await cleanupDir(dir);
  });

  it('创建时保存版式，更新时切换，旧值与非法值都会迁移', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: {
        title: '封面测试',
        photoIds: ['photo-1'],
        stylePreset: 'editorial',
        typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
        coverPreset: 'bw',
      },
    });
    expect(created.statusCode).toBe(201);
    const album = created.json();
    expect(album.coverPreset).toBe('bw');

    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${album.id}`,
      payload: { coverPreset: 'academic' },
    });
    expect(patched.json().coverPreset).toBe('academic');

    const legacy = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${album.id}`,
      payload: { coverPreset: 'street' },
    });
    expect(legacy.json().coverPreset).toBe('bw');

    const invalid = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${album.id}`,
      payload: { coverPreset: 'vogue' },
    });
    expect(invalid.json().coverPreset).toBe('travel');
  });

  it('多区域主题色随创建与更新保存，非法区域被丢弃', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: {
        title: '多区域调色',
        photoIds: ['photo-1'],
        coverPreset: 'travel',
        coverColors: { 'travel:band': '#112233', 'unknown key': '#445566' },
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().coverColors).toEqual({ 'travel:band': '#112233' });

    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${created.json().id}`,
      payload: { coverColors: { 'travel:base': '#AABBCC', 'travel:band': 'not-a-color' } },
    });
    expect(patched.json().coverColors).toEqual({ 'travel:base': '#aabbcc' });
  });

  it('改名后封面刊名文本框同步新书名，其余封面文字保持不变', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: {
        title: '旧书名',
        photoIds: ['photo-1'],
        coverPreset: 'travel',
        layout: [
          {
            id: 'cover',
            elements: [
              { id: 'cover-photo', kind: 'photo', photoId: 'photo-1', x: 0, y: 0, w: 1, h: 1 },
              { id: 'cover-title', kind: 'text', role: 'title', text: '旧书名', x: 0.06, y: 0.05, w: 0.88, h: 0.1 },
            ],
          },
        ],
      },
    });
    const album = created.json();
    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${album.id}`,
      payload: { title: '新书名' },
    });
    const updated = patched.json();
    const coverTextsInLayout = updated.layout[0].elements.filter(
      (element: { kind: string }) => element.kind === 'text',
    );
    const titles = coverTextsInLayout.filter((element: { role?: string }) => element.role === 'title');
    expect(titles).toHaveLength(1);
    expect(titles[0].text).toBe('新书名');
    expect(coverTextsInLayout.some((element: { id: string }) => element.id === 'cover-kicker')).toBe(true);
  });
});
