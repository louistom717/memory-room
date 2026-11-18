/**
 * 虚拟书籍的翻页手势判定。
 *
 * 翻页触发区固定在书页左右边缘各 15% 宽度，并优先于正文区命中：
 * 起点落在边缘时无论下面是什么内容都先按翻页处理，正文区才有机会接自己的交互。
 */
export const TURN_EDGE_RATIO = 0.15;

/** 拖动超过页宽 35% 完成翻页，否则回弹。 */
export const TURN_COMPLETE_RATIO = 0.35;

/** 单击翻页的固定时长：翻起 800ms，含落地前的极轻回弹。 */
export const TURN_DURATION = 800;

/**
 * 前快后慢的缓动，终点略微越过 1 再回落，形成落地回弹。
 * 阅读器内的 800ms 翻页都用同一条曲线。
 */
export const TURN_EASING = 'cubic-bezier(0.2, 0.72, 0.24, 1.02)';

/** 未过半的回弹时长与弹性曲线。 */
export const BOUNCE_DURATION = 300;
export const BOUNCE_EASING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

/** 卷曲程度：翻页到一半时最大，起落两端归零。 */
export function pageCurl(progress: number): number {
  const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  return Math.sin(Math.PI * p);
}

/** 纵向拖动带来的轻微卷曲，归一化到 -1..1。 */
export function dragVerticalCurl(deltaY: number, height: number): number {
  if (!Number.isFinite(deltaY) || !Number.isFinite(height) || height <= 0) return 0;
  return clamp(deltaY / height, -1, 1);
}

export type ReaderHitZone = 'turn-prev' | 'turn-next' | 'body';
export type TurnDirection = 'next' | 'prev';

export function readerHitZone(xRatio: number): ReaderHitZone {
  if (!Number.isFinite(xRatio)) return 'body';
  if (xRatio < TURN_EDGE_RATIO) return 'turn-prev';
  if (xRatio > 1 - TURN_EDGE_RATIO) return 'turn-next';
  return 'body';
}

export function zoneDirection(zone: ReaderHitZone): TurnDirection | null {
  if (zone === 'turn-next') return 'next';
  if (zone === 'turn-prev') return 'prev';
  return null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** 拖动距离相对页宽的比例，反向拖动视为 0。 */
export function dragDistanceRatio(deltaX: number, width: number, dir: TurnDirection): number {
  if (!Number.isFinite(deltaX) || !Number.isFinite(width) || width <= 0) return 0;
  const directional = dir === 'next' ? -deltaX : deltaX;
  return clamp(directional / width, 0, 1);
}

/**
 * 视觉进度：用指数阻尼让书页略微落后于鼠标，手感更接近真实纸张。
 * 甩得越快，画面越接近翻到位；只影响画面，完成判定仍以原始拖动距离为准。
 */
export function dragProgress(
  deltaX: number,
  width: number,
  dir: TurnDirection,
  velocity = 0,
): number {
  const raw = dragDistanceRatio(deltaX, width, dir);
  const speed = Number.isFinite(velocity) ? velocity : 0;
  const forwardSpeed = dir === 'next' ? Math.max(0, -speed) : Math.max(0, speed);
  const boosted = clamp(raw + forwardSpeed * 0.04, 0, 1);
  return clamp(Math.pow(boosted, 1.15), 0, 1);
}

export function shouldCompleteTurn(deltaX: number, width: number, dir: TurnDirection): boolean {
  return dragDistanceRatio(deltaX, width, dir) >= TURN_COMPLETE_RATIO;
}

/** 未过阈值时的弹性回弹，固定 300ms。 */
export function settleDuration(_velocity = 0): number {
  return BOUNCE_DURATION;
}

/** 过阈值后自动补完，与已用掉的拖动时间一起凑满 800ms。 */
export function completeDuration(elapsed: number): number {
  const used = Number.isFinite(elapsed) ? elapsed : 0;
  return Math.round(clamp(TURN_DURATION - used, 120, TURN_DURATION));
}

export function turnAngle(progress: number, dir: TurnDirection): number {
  const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  const angle = (dir === 'next' ? -1 : 1) * p * 180;
  return angle === 0 ? 0 : angle;
}

export interface PaperFrictionParams {
  duration: number;
  gain: number;
  filterHz: number;
  q: number;
}

/** WebAudio 合成纸张摩擦声的参数，不依赖任何外部音频文件。 */
export function paperFrictionParams(progress: number): PaperFrictionParams {
  const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  return {
    duration: 0.16 + p * 0.12,
    gain: 0.035 + p * 0.045,
    filterHz: 1300 + p * 1100,
    q: 0.7,
  };
}
