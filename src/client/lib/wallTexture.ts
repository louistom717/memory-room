/**
 * 自定义墙纸的镜像拼接。
 *
 * 单张图片直接 repeat 时，块与块之间是硬接缝，缩小墙面后会看到明显的方格。
 * 这里把原图拼成 2×2 的镜像瓦片：右上水平翻转、左下垂直翻转、右下双向翻转，
 * 相邻边天然同色，平铺后远看是一整片连续纹理。
 */

/** 合成瓦片里单个原图的尺寸与整块瓦片尺寸。 */
export interface MirrorTilePlan {
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
}

/**
 * 计算镜像瓦片尺寸：先把原图收敛到 maxSide 以内，再拼成两倍宽高的瓦片。
 * 尺寸非法时返回 null，调用方回退到原图直接平铺。
 */
export function mirrorTilePlan(
  naturalWidth: number,
  naturalHeight: number,
  maxSide = 1600,
): MirrorTilePlan | null {
  if (!Number.isFinite(naturalWidth) || !Number.isFinite(naturalHeight)) return null;
  if (naturalWidth <= 0 || naturalHeight <= 0) return null;
  const limit = Number.isFinite(maxSide) && maxSide > 0 ? maxSide : 1600;
  const ratio = Math.min(1, limit / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * ratio));
  const height = Math.max(1, Math.round(naturalHeight * ratio));
  return { width, height, tileWidth: width * 2, tileHeight: height * 2 };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('墙纸图片加载失败'));
    image.src = src;
  });
}

/**
 * 把原图合成成镜像瓦片，返回可直接作为 background-image 的 data URL。
 * 失败（图片加载不了、canvas 不可用）时返回 null，由调用方回退原图。
 */
export async function buildMirrorWallpaperTile(
  src: string,
  maxSide = 1600,
): Promise<string | null> {
  const image = await loadImage(src);
  const plan = mirrorTilePlan(image.naturalWidth, image.naturalHeight, maxSide);
  if (!plan) return null;
  const { width, height, tileWidth, tileHeight } = plan;

  const tile = document.createElement('canvas');
  tile.width = tileWidth;
  tile.height = tileHeight;
  const ctx = tile.getContext('2d');
  if (!ctx) return null;

  // 左上：原图
  ctx.drawImage(image, 0, 0, width, height);
  // 右上：水平镜像
  ctx.save();
  ctx.translate(tileWidth, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(image, 0, 0, width, height);
  ctx.restore();

  // 下半部分：把已经拼好的上半行整体垂直镜像
  const topRow = document.createElement('canvas');
  topRow.width = tileWidth;
  topRow.height = height;
  const topCtx = topRow.getContext('2d');
  if (!topCtx) return null;
  topCtx.drawImage(tile, 0, 0, tileWidth, height, 0, 0, tileWidth, height);
  ctx.save();
  ctx.translate(0, tileHeight);
  ctx.scale(1, -1);
  ctx.drawImage(topRow, 0, 0, tileWidth, height);
  ctx.restore();

  return tile.toDataURL('image/jpeg', 0.92);
}
