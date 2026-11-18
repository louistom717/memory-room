import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROOM_CAMERA,
  ROOM_PITCH_LIMIT,
  clampPitch,
  normalizeYaw,
  roomAngles,
  roomRadius,
  walkDepth,
  yawToward,
} from '../../src/shared/room.ts';

const page = readFileSync(new URL('../../src/client/pages/ExhibitionPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/exhibition.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('第一人称漫游：相机几何', () => {
  it('一圈墙面按数量均分角度，第一面正对镜头', () => {
    expect(roomAngles(1)).toEqual([0]);
    expect(roomAngles(4)).toEqual([0, 90, 180, 270]);
    expect(roomAngles(3)).toEqual([0, 120, 240]);
    expect(roomAngles(0)).toEqual([]);
    expect(roomAngles(Number.NaN)).toEqual([]);
  });

  it('房间半径随墙数变化，一到两面墙退化成前后平行墙', () => {
    expect(roomRadius(1)).toBe(300);
    expect(roomRadius(2)).toBe(300);
    expect(roomRadius(3)).toBe(289);
    expect(roomRadius(4)).toBe(500);
    expect(roomRadius(6)).toBe(866);
  });

  it('俯仰限制在安全范围内，不会翻转视角', () => {
    expect(DEFAULT_ROOM_CAMERA).toEqual({ yaw: 0, pitch: 0, depth: 0 });
    expect(ROOM_PITCH_LIMIT).toBe(18);
    expect(clampPitch(0)).toBe(0);
    expect(clampPitch(30)).toBe(ROOM_PITCH_LIMIT);
    expect(clampPitch(-40)).toBe(-ROOM_PITCH_LIMIT);
    expect(clampPitch(Number.NaN)).toBe(0);
  });

  it('水平转向做 0–360 归一化，滚过一圈不会累加成异常角度', () => {
    expect(normalizeYaw(0)).toBe(0);
    expect(normalizeYaw(360)).toBe(0);
    expect(normalizeYaw(450)).toBe(90);
    expect(normalizeYaw(-90)).toBe(270);
    expect(normalizeYaw(Number.NaN)).toBe(0);
  });
});

describe('第一人称漫游：点击地面移动', () => {
  it('只有视口下半部分算地面，越靠下走得越远', () => {
    const radius = roomRadius(4);
    expect(walkDepth(0.2, radius)).toBe(0);
    expect(walkDepth(0.52, radius)).toBe(0);
    expect(walkDepth(1, radius)).toBe(Math.round(radius * 0.55));
    expect(walkDepth(0.76, radius)).toBeGreaterThan(0);
    expect(walkDepth(0.76, radius)).toBeLessThan(walkDepth(0.9, radius));
    // 点到画面上方不会把相机推穿墙
    expect(walkDepth(2, radius)).toBe(Math.round(radius * 0.55));
  });

  it('点击偏左/偏右时视线跟着轻微带过去，正中间保持原有朝向', () => {
    expect(yawToward(0, 0.5)).toBe(0);
    expect(yawToward(0, 1)).toBe(18);
    expect(yawToward(0, 0)).toBe(342);
    expect(yawToward(350, 1)).toBe(8);
  });
});

describe('第一人称漫游：交互接线', () => {
  it('漫游画面用 pointer 事件同时支持鼠标与单指触屏', () => {
    expect(page).toContain('onPointerDown={onRoomPointerDown}');
    expect(page).toContain('onPointerMove={onRoomPointerMove}');
    expect(page).toContain('onPointerUp={onRoomPointerUp}');
    expect(page).toContain('onPointerCancel={onRoomPointerUp}');
    expect(page).toContain('setPointerCapture(event.pointerId)');
    expect(page).toContain("event.pointerType === 'mouse'");
  });

  it('左右拖动转向、上下拖动微调俯仰，拖动时不走过渡避免拖影', () => {
    const move = page.slice(page.indexOf('const onRoomPointerMove'), page.indexOf('const onRoomPointerUp'));
    expect(move).toContain('drag.yaw + dx * ROOM_YAW_PER_PX');
    expect(move).toContain('drag.pitch - dy * ROOM_PITCH_PER_PX');
    expect(move).toContain('clampPitch');
    expect(css).toContain('.ex-room.is-dragging .ex-room-scene');
    expect(rule('.ex-room.is-dragging .ex-room-scene')).toMatch(/transition:\s*none/);
  });

  it('单击地面才移动，拖拽超过阈值不会误触移动', () => {
    const up = page.slice(page.indexOf('const onRoomPointerUp'), page.indexOf('const removeSelected'));
    expect(up).toContain('if (!drag || drag.moved) return;');
    expect(up).toContain('if (yRatio < ROOM_FLOOR_RATIO) return;');
    expect(up).toContain('yawToward(prev.yaw, xRatio)');
    expect(up).toContain('walkDepth(yRatio, radius)');
  });

  it('点画作与底部导航不参与转向，画作继续走放大逻辑', () => {
    expect(page).toContain("target.closest('.ex-work, .ex-fp-nav, .ex-audio')");
    const roomWall = page.slice(page.indexOf('const renderRoomWall'), page.indexOf('const visitRoom'));
    expect(roomWall).toContain('setSpotlightId(item.id)');
    expect(roomWall).toContain('setAutoTour(false)');
  });

  it('底部半透明导航一键跳到对应展区，镜头同步转过去', () => {
    expect(page).toContain('className={`ex-fp-nav-item ${index === safeWallIndex ? \'is-active\' : \'\'}`}');
    expect(page).toContain('onClick={() => jumpToWall(index)}');
    const jump = page.slice(page.indexOf('const jumpToWall'), page.indexOf('const onRoomPointerDown'));
    expect(jump).toContain('setWallIndex(index)');
    expect(jump).toContain('yaw: angles[index] ?? 0');
    expect(rule('.ex-fp-nav')).toMatch(/rgba\(255,\s*255,\s*255,\s*0\.42\)/);
    expect(rule('.ex-fp-nav')).toMatch(/backdrop-filter/);
  });
});

describe('第一人称漫游：空间透视与取景', () => {
  it('墙面按角度围成一圈，用 CSS 3D 透视渲染', () => {
    expect(page).toContain('transform: `rotateY(${roomAngleList[index] ?? 0}deg) translateZ(${-roomRadiusPx}px)`');
    expect(rule('.ex-room')).toMatch(/perspective:\s*1200px/);
    expect(rule('.ex-room')).toMatch(/touch-action:\s*none/);
    expect(rule('.ex-room-scene')).toMatch(/transform-style:\s*preserve-3d/);
    expect(rule('.ex-room-scene')).toMatch(
      /translate3d\(0,\s*0,\s*var\(--fp-depth,\s*0px\)\)\s*rotateX\(var\(--fp-pitch,\s*0deg\)\)\s*rotateY\(var\(--fp-yaw,\s*0deg\)\)/,
    );
  });

  it('转向与移动用 300ms 缓动过渡，空间与光影一起变化', () => {
    expect(rule('.ex-room-scene')).toMatch(/transition:\s*transform\s*300ms/);
    expect(rule('.ex-room')).toMatch(/perspective-origin/);
  });

  it('进入参观时一次取齐所有墙面的照片，旋转时不出现空白墙面', () => {
    const ids = page.slice(page.indexOf('const roomPhotoIds'), page.indexOf('const photoMap'));
    expect(ids).toContain('for (const entry of hall?.walls ?? [])');
    expect(ids).toContain("mode === 'visit'");
    expect(ids).toContain('api.photosByIds(roomPhotoIds)');
    expect(page).toContain('const visitItems = useMemo(() => (hall ? hall.walls.flatMap((entry) => entry.items) : []), [hall]);');
  });

  it('切墙（方向键或导航）后镜头自动对准当前展区', () => {
    expect(page).toContain("if (mode !== 'visit' || !hall) return;");
    expect(page).toContain('setCamera({ yaw: angles[safeWallIndex] ?? 0, pitch: 0, depth: 0 })');
  });
});
