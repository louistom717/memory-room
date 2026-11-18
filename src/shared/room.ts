/**
 * 第一人称漫游的几何与手感参数。
 * 展厅用 CSS 3D 拼成一圈墙，相机只做「转向、俯仰、前后移动」三件事，
 * 所有数值都保持有限范围，避免视角穿墙或翻转。
 */
export const ROOM_WALL_WIDTH = 1000;
export const ROOM_WALL_HEIGHT = 562;
export const ROOM_PITCH_LIMIT = 18;
export const ROOM_YAW_PER_PX = 0.22;
export const ROOM_PITCH_PER_PX = 0.08;
/** 视口下方这个比例以下算地面，点击才触发移动 */
export const ROOM_FLOOR_RATIO = 0.52;

export interface RoomCamera {
  yaw: number;
  pitch: number;
  depth: number;
}

export const DEFAULT_ROOM_CAMERA: RoomCamera = { yaw: 0, pitch: 0, depth: 0 };

/** 每面墙在房间里的角度（0 为初始正对镜头的那面） */
export function roomAngles(count: number): number[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const n = Math.floor(count);
  return Array.from({ length: n }, (_, index) => (360 / n) * index);
}

/** 多面墙围成正多边形时，墙面到房间中心的距离 */
export function roomRadius(count: number): number {
  const n = Math.floor(Number.isFinite(count) ? count : 0);
  // 一面或两面墙时退化成前后两块平行墙面
  if (n <= 2) return 300;
  return Math.round(ROOM_WALL_WIDTH / (2 * Math.tan(Math.PI / n)));
}

export function clampPitch(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-ROOM_PITCH_LIMIT, Math.min(ROOM_PITCH_LIMIT, value));
}

export function normalizeYaw(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const wrapped = ((value % 360) + 360) % 360;
  return wrapped === 0 ? 0 : wrapped;
}

/** 点击地面后向前走的距离：越靠画面下方走得越远，但不越过墙面 */
export function walkDepth(yRatio: number, radius: number): number {
  const max = Math.max(40, radius * 0.55);
  const ratio = Number.isFinite(yRatio) ? yRatio : 0;
  const t = Math.max(0, Math.min(1, (ratio - ROOM_FLOOR_RATIO) / (1 - ROOM_FLOOR_RATIO)));
  return Math.round(max * t);
}

/** 点击位置偏左/偏右时顺带把视线带过去一点，移动方向更符合直觉 */
export function yawToward(baseYaw: number, xRatio: number): number {
  const ratio = Number.isFinite(xRatio) ? Math.max(0, Math.min(1, xRatio)) : 0.5;
  return normalizeYaw(baseYaw + (ratio - 0.5) * 36);
}
