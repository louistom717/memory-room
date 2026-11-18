import type { AlbumLayoutElement, AlbumLayoutPage, AlbumPageTemplate } from './types.ts';

export interface TemplateBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PageTemplateMeta {
  label: string;
  description: string;
}

/** 四种内页模板；自由排版不在这张表里，作为单独选项存在。 */
export const PAGE_TEMPLATES: Record<Exclude<AlbumPageTemplate, 'free'>, PageTemplateMeta> = {
  full: { label: '整页大图', description: '照片铺满整页，文字叠在页脚' },
  stacked: { label: '上图下文', description: '上方照片，下方留白写正文' },
  duo: { label: '双图并列', description: '两张照片左右并排，文字在下方' },
  text: { label: '纯文字页', description: '只排文字，适合章节页或随笔' },
};

export const PAGE_TEMPLATE_IDS = ['full', 'stacked', 'duo', 'text'] as const;

export function normalizePageTemplate(value: unknown): AlbumPageTemplate {
  return value === 'full' || value === 'stacked' || value === 'duo' || value === 'text' || value === 'free'
    ? value
    : 'free';
}

const PHOTO_REGION: Record<Exclude<AlbumPageTemplate, 'free'>, TemplateBox> = {
  full: { x: 0, y: 0, w: 1, h: 1 },
  stacked: { x: 0.06, y: 0.05, w: 0.88, h: 0.55 },
  duo: { x: 0.05, y: 0.07, w: 0.9, h: 0.55 },
  // 纯文字页正常没有照片；若用户仍加了照片，改用「上图下文」的照片区
  text: { x: 0.06, y: 0.05, w: 0.88, h: 0.55 },
};

const TEXT_REGION: Record<Exclude<AlbumPageTemplate, 'free'>, TemplateBox> = {
  full: { x: 0.06, y: 0.76, w: 0.88, h: 0.18 },
  stacked: { x: 0.07, y: 0.64, w: 0.86, h: 0.28 },
  duo: { x: 0.06, y: 0.67, w: 0.88, h: 0.25 },
  text: { x: 0.12, y: 0.14, w: 0.76, h: 0.72 },
};

function resolvedTextRegion(
  key: Exclude<AlbumPageTemplate, 'free'>,
  hasPhotos: boolean,
): TemplateBox {
  // 纯文字页若带了照片，照片收在上方，文字让到下方，避免叠在一起
  return key === 'text' && hasPhotos ? TEXT_REGION.stacked : TEXT_REGION[key];
}

/** 按模板把照片排进照片区：整页大图竖向分行，其余模板横向等分或两列。 */
export function templatePhotoBoxes(template: AlbumPageTemplate, count: number): TemplateBox[] {
  if (count <= 0 || normalizePageTemplate(template) === 'free') return [];
  const key = normalizePageTemplate(template) as Exclude<AlbumPageTemplate, 'free'>;
  const region = PHOTO_REGION[key];
  if (key === 'full') {
    const h = region.h / count;
    return Array.from({ length: count }, (_, index) => ({
      x: region.x,
      y: region.y + index * h,
      w: region.w,
      h,
    }));
  }
  if (key === 'duo') {
    const cols = Math.min(count, 2);
    const rows = Math.ceil(count / cols);
    const w = region.w / cols;
    const h = region.h / rows;
    return Array.from({ length: count }, (_, index) => ({
      x: region.x + (index % cols) * w,
      y: region.y + Math.floor(index / cols) * h,
      w,
      h,
    }));
  }
  const w = region.w / count;
  return Array.from({ length: count }, (_, index) => ({
    x: region.x + index * w,
    y: region.y,
    w,
    h: region.h,
  }));
}

/** 按模板把文字排进文字区：多段文字竖向等分。hasPhotos 用于纯文字页带照片时的避让。 */
export function templateTextBoxes(
  template: AlbumPageTemplate,
  count: number,
  hasPhotos = false,
): TemplateBox[] {
  if (count <= 0 || normalizePageTemplate(template) === 'free') return [];
  const key = normalizePageTemplate(template) as Exclude<AlbumPageTemplate, 'free'>;
  const region = resolvedTextRegion(key, hasPhotos);
  const h = region.h / count;
  return Array.from({ length: count }, (_, index) => ({
    x: region.x,
    y: region.y + index * h,
    w: region.w,
    h,
  }));
}

/**
 * 把一页按模板重新摆放：照片与文字都保留，只改位置和大小。
 * 切到自由排版时原样返回，让用户继续拖动当前看到的位置。
 */
export function applyPageTemplate(page: AlbumLayoutPage, template: AlbumPageTemplate): AlbumLayoutPage {
  const next = normalizePageTemplate(template);
  if (next === 'free') return { ...page, template: 'free' };
  const photos = page.elements.filter((el) => el.kind === 'photo');
  const texts = page.elements.filter((el) => el.kind === 'text');
  const photoBoxes = templatePhotoBoxes(next, photos.length);
  const textBoxes = templateTextBoxes(next, texts.length, photos.length > 0);
  const elements: AlbumLayoutElement[] = [
    ...photos.map((el, index) => ({ ...el, ...photoBoxes[index] })),
    ...texts.map((el, index) => ({ ...el, ...textBoxes[index] })),
  ];
  return { ...page, template: next, elements };
}
