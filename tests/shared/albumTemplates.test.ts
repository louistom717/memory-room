import { describe, expect, it } from 'vitest';
import {
  PAGE_TEMPLATES,
  PAGE_TEMPLATE_IDS,
  applyPageTemplate,
  normalizePageTemplate,
  templatePhotoBoxes,
  templateTextBoxes,
} from '../../src/shared/albumTemplates.ts';
import { defaultLayoutFor, normalizeAlbumLayout } from '../../src/shared/albumLayout.ts';
import type { AlbumLayoutElement, AlbumLayoutPage } from '../../src/shared/types.ts';

function element(id: string, x = 0.2, y = 0.3, w = 0.4, h = 0.5): AlbumLayoutElement {
  return { id, kind: 'photo', photoId: id, x, y, w, h };
}

function textElement(id: string, text: string): AlbumLayoutElement {
  return { id, kind: 'text', text, role: 'body', x: 0.1, y: 0.1, w: 0.8, h: 0.2, fontSize: 3.2 };
}

function page(elements: AlbumLayoutElement[]): AlbumLayoutPage {
  return { id: 'page-2', elements };
}

describe('内页模板：四种版式', () => {
  it('提供整页大图、上图下文、双图并列、纯文字页四种模板', () => {
    expect([...PAGE_TEMPLATE_IDS]).toEqual(['full', 'stacked', 'duo', 'text']);
    expect(PAGE_TEMPLATES.full.label).toBe('整页大图');
    expect(PAGE_TEMPLATES.stacked.label).toBe('上图下文');
    expect(PAGE_TEMPLATES.duo.label).toBe('双图并列');
    expect(PAGE_TEMPLATES.text.label).toBe('纯文字页');
  });

  it('未知模板回落自由排版，旧数据不会被重新摆放', () => {
    expect(normalizePageTemplate('duo')).toBe('duo');
    expect(normalizePageTemplate('free')).toBe('free');
    expect(normalizePageTemplate(undefined)).toBe('free');
    expect(normalizePageTemplate('magazine')).toBe('free');
  });
});

describe('内页模板：照片与文字的区域', () => {
  it('整页大图：单张铺满整页，多张竖向等分且不重叠', () => {
    expect(templatePhotoBoxes('full', 1)).toEqual([{ x: 0, y: 0, w: 1, h: 1 }]);
    const two = templatePhotoBoxes('full', 2);
    expect(two).toHaveLength(2);
    expect(two[0].y + two[0].h).toBeCloseTo(two[1].y, 6);
    expect(two[1].y + two[1].h).toBeCloseTo(1, 6);
    for (const box of two) expect(box.w).toBe(1);
    // 文字叠在页脚，不和整页大图抢位置
    const text = templateTextBoxes('full', 1)[0];
    expect(text.y).toBeGreaterThan(0.7);
    expect(text.y + text.h).toBeLessThanOrEqual(1);
  });

  it('上图下文：照片在上、文字在下，互不重叠', () => {
    const photos = templatePhotoBoxes('stacked', 1);
    const texts = templateTextBoxes('stacked', 2);
    expect(photos[0].y + photos[0].h).toBeLessThanOrEqual(texts[0].y);
    for (const box of texts) {
      expect(box.y + box.h).toBeLessThanOrEqual(1);
      expect(box.w).toBeGreaterThan(0);
    }
    // 两段文字竖向排开，不重叠
    expect(texts[0].y + texts[0].h).toBeCloseTo(texts[1].y, 6);
    // 两张照片左右并排
    const duoPhotos = templatePhotoBoxes('stacked', 2);
    expect(duoPhotos[0].x + duoPhotos[0].w).toBeCloseTo(duoPhotos[1].x, 6);
  });

  it('双图并列：两张照片左右各半，第三张换行，文字在下方', () => {
    const two = templatePhotoBoxes('duo', 2);
    expect(two[0].y).toBeCloseTo(two[1].y, 6);
    expect(two[0].x + two[0].w).toBeCloseTo(two[1].x, 6);
    expect(two[1].x + two[1].w).toBeLessThanOrEqual(1);

    const three = templatePhotoBoxes('duo', 3);
    expect(three[2].y).toBeGreaterThan(three[0].y);

    const text = templateTextBoxes('duo', 1)[0];
    for (const box of three.slice(0, 2)) {
      expect(box.y + box.h).toBeLessThanOrEqual(text.y);
    }
  });

  it('纯文字页：文字居中铺开；若仍带照片则收在上方', () => {
    const texts = templateTextBoxes('text', 2);
    expect(texts[0].y).toBeGreaterThan(0.1);
    expect(texts[1].y + texts[1].h).toBeLessThanOrEqual(1);
    expect(texts[0].y + texts[0].h).toBeCloseTo(texts[1].y, 6);

    const photos = templatePhotoBoxes('text', 1);
    const textWithPhoto = templateTextBoxes('text', 1, true)[0];
    expect(photos[0].y + photos[0].h).toBeLessThanOrEqual(textWithPhoto.y);
  });
});

describe('内页模板：切换不丢内容', () => {
  const source = page([element('a'), element('b'), textElement('t1', '一段正文')]);

  it('应用模板只改位置，照片、文字、字号与元素数量全部保留', () => {
    for (const template of PAGE_TEMPLATE_IDS) {
      const next = applyPageTemplate(source, template);
      expect(next.template).toBe(template);
      expect(next.elements).toHaveLength(source.elements.length);
      const photoIds = next.elements.filter((el) => el.kind === 'photo').map((el) => el.photoId);
      expect(photoIds).toEqual(['a', 'b']);
      const text = next.elements.find((el) => el.id === 't1');
      expect(text?.text).toBe('一段正文');
      expect(text?.fontSize).toBe(3.2);
      for (const el of next.elements) {
        expect(el.x).toBeGreaterThanOrEqual(0);
        expect(el.y).toBeGreaterThanOrEqual(0);
        expect(el.x + el.w).toBeLessThanOrEqual(1.0001);
        expect(el.y + el.h).toBeLessThanOrEqual(1.0001);
      }
    }
  });

  it('切回自由排版时保留当前坐标，方便继续拖动', () => {
    const stacked = applyPageTemplate(source, 'stacked');
    const free = applyPageTemplate(stacked, 'free');
    expect(free.template).toBe('free');
    expect(free.elements.map((el) => [el.x, el.y, el.w, el.h])).toEqual(
      stacked.elements.map((el) => [el.x, el.y, el.w, el.h]),
    );
  });

  it('模板页面的文字排在照片之后，保证文字层在上', () => {
    const next = applyPageTemplate(source, 'full');
    const kinds = next.elements.map((el) => el.kind);
    expect(kinds.indexOf('text')).toBeGreaterThan(kinds.lastIndexOf('photo'));
  });
});

describe('内页模板：默认排版与存储', () => {
  it('新建影集内页一律按自由排版保存，初始位置仍参考模板摆好', () => {
    const layout = defaultLayoutFor({
      title: '测试影集',
      coverPhotoId: 'a',
      photoIds: ['a', 'b', 'c'],
      stylePreset: 'editorial',
    });
    expect(layout[0].template).toBeUndefined();
    expect(layout.slice(1).map((p) => p.template)).toEqual(['free', 'free', 'free']);

    const diary = defaultLayoutFor({
      title: '测试影集',
      coverPhotoId: 'a',
      photoIds: ['a', 'b', 'c'],
      stylePreset: 'diary',
    });
    expect(diary.slice(1).map((p) => p.template)).toEqual(['free', 'free']);
    const duoPage = diary[1];
    const boxes = duoPage.elements.filter((el) => el.kind === 'photo');
    expect(boxes).toHaveLength(2);
    expect(boxes[0].x + boxes[0].w).toBeCloseTo(boxes[1].x, 6);
  });

  it('保存与读取时保留模板标记，旧排版缺少标记按自由排版处理', () => {
    const parsed = normalizeAlbumLayout([
      { id: 'p1', elements: [element('a')] },
      { id: 'p2', template: 'duo', elements: [element('b'), element('c')] },
      { id: 'p3', template: 'nope', elements: [textElement('t', '文字')] },
    ]);
    expect(parsed?.map((p) => p.template)).toEqual(['free', 'duo', 'free']);
  });
});
