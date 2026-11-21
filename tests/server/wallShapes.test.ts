import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

function shape(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    type: 'shape',
    shape: 'rect',
    x: 0.3,
    y: 0.3,
    scale: 1,
    rotation: 0,
    zIndex: 5,
    width: 1,
    height: 1,
    strokeColor: '#3a322a',
    fillColor: '#c1743c',
    fillEnabled: true,
    lineWidth: 3,
    ...overrides,
  };
}

describe('随心贴：工具栏图形', () => {
  let server: TestServer;
  let dir: string;

  const getWall = async () =>
    (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();

  const saveWall = async (wall: { currentWallId: string }, items: unknown[]) =>
    server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: { wallId: wall.currentWallId, items },
    });

  beforeAll(async () => {
    dir = await tempDir('memory-wall-shapes-');
    server = await startServer(dir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dir);
  });

  it('矩形/圆形/箭头的位置、尺寸与样式保存后重启仍在', async () => {
    const wall = await getWall();
    const items = [
      shape('rect-1', {
        x: 0.25,
        y: 0.3,
        scale: 1.2,
        rotation: 270,
        zIndex: 3,
        width: 1.7,
        height: 0.9,
        strokeColor: '#A1B2C3',
        fillColor: '#00FF00',
        fillEnabled: true,
        lineWidth: 6,
      }),
      shape('circle-1', {
        shape: 'circle',
        x: 0.7,
        y: 0.3,
        scale: 0.9,
        rotation: -181,
        zIndex: 4,
        width: 1.1,
        height: 1.4,
        strokeColor: '#112233',
        fillColor: '#445566',
        fillEnabled: false,
        lineWidth: 2,
      }),
      shape('arrow-1', {
        shape: 'arrow',
        x: 0.5,
        y: 0.7,
        scale: 1,
        rotation: 90,
        zIndex: 5,
        width: 2.2,
        height: 0.6,
        strokeColor: '#ff8800',
        fillEnabled: undefined,
        lineWidth: 3.5,
      }),
    ];
    const put = await saveWall(wall, items);
    expect(put.statusCode).toBe(200);

    const saved = new Map(
      (put.json().items as Record<string, unknown>[]).map((item) => [item.id as string, item]),
    );
    expect(saved.get('rect-1')).toMatchObject({
      type: 'shape',
      shape: 'rect',
      x: 0.25,
      y: 0.3,
      scale: 1.2,
      rotation: -90,
      zIndex: 3,
      width: 1.7,
      height: 0.9,
      strokeColor: '#a1b2c3',
      fillColor: '#00ff00',
      fillEnabled: true,
      lineWidth: 6,
    });
    expect(saved.get('circle-1')).toMatchObject({
      shape: 'circle',
      rotation: 179,
      fillEnabled: false,
      strokeColor: '#112233',
      fillColor: '#445566',
      lineWidth: 2,
    });
    // 箭头默认不填充，线条色单独保存
    expect(saved.get('arrow-1')).toMatchObject({
      shape: 'arrow',
      rotation: 90,
      fillEnabled: false,
      strokeColor: '#ff8800',
      lineWidth: 3.5,
    });

    await server.close();
    server = await startServer(dir);
    const after = new Map(
      ((await getWall()).items as Record<string, unknown>[]).map((item) => [item.id as string, item]),
    );
    expect(after.size).toBe(3);
    expect(after.get('rect-1')).toMatchObject({
      rotation: -90,
      strokeColor: '#a1b2c3',
      fillColor: '#00ff00',
      lineWidth: 6,
      width: 1.7,
      height: 0.9,
    });
    expect(after.get('circle-1')).toMatchObject({ rotation: 179, fillEnabled: false });
    expect(after.get('arrow-1')).toMatchObject({ rotation: 90, strokeColor: '#ff8800' });
  });

  it('非法颜色或未知图形整批拒绝，墙面保持原样', async () => {
    const before = await getWall();
    const beforeIds = (before.items as { id: string }[]).map((item) => item.id);

    const badColor = await saveWall(before, [
      ...before.items,
      shape('bad-color', { strokeColor: 'red' }),
    ]);
    expect(badColor.statusCode).toBe(400);

    const badFill = await saveWall(before, [
      ...before.items,
      shape('bad-fill', { fillColor: '#12345' }),
    ]);
    expect(badFill.statusCode).toBe(400);

    const badKind = await saveWall(before, [
      ...before.items,
      shape('bad-kind', { shape: 'star' }),
    ]);
    expect(badKind.statusCode).toBe(400);

    const after = await getWall();
    expect((after.items as { id: string }[]).map((item) => item.id)).toEqual(beforeIds);
    expect((after.items as { id: string }[]).some((item) => item.id === 'bad-color')).toBe(false);
  });

  it('直线与画笔保存轨迹点，重启后保持；轨迹非法整批拒绝', async () => {
    const wall = await getWall();
    const line = shape('line-1', {
      shape: 'line',
      points: [
        { x: 2, y: 50 },
        { x: 98, y: 50 },
      ],
      strokeColor: '#112233',
      lineWidth: 5,
    });
    const brush = shape('brush-1', {
      shape: 'brush',
      points: [
        { x: 0, y: 0 },
        { x: 50, y: 20 },
        { x: 100, y: 100 },
      ],
      strokeColor: '#445566',
      lineWidth: 7,
      fillEnabled: true,
    });
    const put = await saveWall(wall, [...wall.items, line, brush]);
    expect(put.statusCode).toBe(200);
    const saved = new Map(
      (put.json().items as Record<string, unknown>[]).map((item) => [item.id as string, item]),
    );
    expect(saved.get('line-1')).toMatchObject({
      shape: 'line',
      points: [
        { x: 2, y: 50 },
        { x: 98, y: 50 },
      ],
      strokeColor: '#112233',
      lineWidth: 5,
      fillEnabled: false,
    });
    expect(saved.get('brush-1')).toMatchObject({
      shape: 'brush',
      points: [
        { x: 0, y: 0 },
        { x: 50, y: 20 },
        { x: 100, y: 100 },
      ],
      strokeColor: '#445566',
      lineWidth: 7,
      // 画笔只保留颜色与粗细，不接受填充
      fillEnabled: false,
    });

    await server.close();
    server = await startServer(dir);
    const afterRestart = new Map(
      ((await getWall()).items as Record<string, unknown>[]).map((item) => [item.id as string, item]),
    );
    expect(afterRestart.get('line-1')).toMatchObject({
      points: [
        { x: 2, y: 50 },
        { x: 98, y: 50 },
      ],
    });
    expect(afterRestart.get('brush-1')).toMatchObject({
      points: [
        { x: 0, y: 0 },
        { x: 50, y: 20 },
        { x: 100, y: 100 },
      ],
    });

    const before = await getWall();
    const beforeIds = (before.items as { id: string }[]).map((item) => item.id);
    const missingPoints = await saveWall(before, [
      ...before.items,
      shape('brush-missing', { shape: 'brush' }),
    ]);
    expect(missingPoints.statusCode).toBe(400);
    const outOfRange = await saveWall(before, [
      ...before.items,
      shape('line-bad', { shape: 'line', points: [{ x: 0, y: 0 }, { x: 120, y: 0 }] }),
    ]);
    expect(outOfRange.statusCode).toBe(400);
    const tooFew = await saveWall(before, [
      ...before.items,
      shape('line-short', { shape: 'line', points: [{ x: 0, y: 0 }] }),
    ]);
    expect(tooFew.statusCode).toBe(400);

    const after = await getWall();
    expect((after.items as { id: string }[]).map((item) => item.id)).toEqual(beforeIds);
  });

  it('所有图形都能切换实线/虚线，未知值按实线保存且重启后保持', async () => {
    const wall = await getWall();
    const items = [
      ...wall.items,
      shape('dash-line', {
        shape: 'line',
        points: [
          { x: 2, y: 50 },
          { x: 98, y: 50 },
        ],
        lineStyle: 'dashed',
        fillEnabled: false,
      }),
      shape('dash-brush', {
        shape: 'brush',
        points: [
          { x: 10, y: 10 },
          { x: 50, y: 60 },
          { x: 90, y: 20 },
        ],
        lineStyle: 'dashed',
        fillEnabled: false,
      }),
      shape('dash-arrow', { shape: 'arrow', lineStyle: 'dashed' }),
      shape('dash-bad', { shape: 'rect', lineStyle: 'wavy' }),
    ];
    const put = await saveWall(wall, items);
    expect(put.statusCode).toBe(200);
    const saved = new Map(
      (put.json().items as Record<string, unknown>[]).map((item) => [item.id as string, item]),
    );
    expect(saved.get('dash-line')).toMatchObject({ lineStyle: 'dashed' });
    expect(saved.get('dash-brush')).toMatchObject({ lineStyle: 'dashed' });
    expect(saved.get('dash-arrow')).toMatchObject({ lineStyle: 'dashed' });
    expect(saved.get('dash-bad')).toMatchObject({ lineStyle: 'solid' });

    await server.close();
    server = await startServer(dir);
    const after = new Map(
      ((await getWall()).items as Record<string, unknown>[]).map((item) => [item.id as string, item]),
    );
    expect(after.get('dash-line')).toMatchObject({ lineStyle: 'dashed' });
    expect(after.get('dash-arrow')).toMatchObject({ lineStyle: 'dashed' });
  });

  it('三角形/四边形/梯形保存顶点，允许凹形与出框顶点，重启后保持', async () => {
    const wall = await getWall();
    const triangleVerts = [
      { x: 50, y: 2 },
      { x: 2, y: 98 },
      { x: 98, y: 98 },
    ];
    // 自交的四边形也要原样保存（允许凹形与边交叉）
    const quadVerts = [
      { x: 2, y: 2 },
      { x: 98, y: 98 },
      { x: 2, y: 98 },
      { x: 98, y: 2 },
    ];
    // 上底被拖到图形框外，但上下底保持平行
    const trapezoidVerts = [
      { x: -40, y: 10 },
      { x: 40, y: 10 },
      { x: 98, y: 98 },
      { x: 2, y: 98 },
    ];
    const items = [
      ...wall.items,
      shape('triangle-1', { shape: 'triangle', vertices: triangleVerts }),
      shape('quad-1', { shape: 'quad', vertices: quadVerts }),
      shape('trapezoid-1', { shape: 'trapezoid', vertices: trapezoidVerts }),
      shape('quad-default', { shape: 'quad' }),
    ];
    const put = await saveWall(wall, items);
    expect(put.statusCode).toBe(200);
    const saved = new Map(
      (put.json().items as Record<string, unknown>[]).map((item) => [item.id as string, item]),
    );
    expect(saved.get('triangle-1')).toMatchObject({ vertices: triangleVerts, fillEnabled: true });
    expect(saved.get('quad-1')).toMatchObject({ vertices: quadVerts });
    expect(saved.get('trapezoid-1')).toMatchObject({ vertices: trapezoidVerts });
    expect((saved.get('quad-default') as { vertices: unknown[] }).vertices).toHaveLength(4);

    await server.close();
    server = await startServer(dir);
    const after = new Map(
      ((await getWall()).items as Record<string, unknown>[]).map((item) => [item.id as string, item]),
    );
    expect(after.get('triangle-1')).toMatchObject({ vertices: triangleVerts });
    expect(after.get('quad-1')).toMatchObject({ vertices: quadVerts });
    expect(after.get('trapezoid-1')).toMatchObject({ vertices: trapezoidVerts });
  });

  it('多边形顶点数量不匹配或超出安全范围时整批拒绝，墙面不变', async () => {
    const wall = await getWall();
    const before = wall.items.map((item: { id: string }) => item.id);
    const badItems = [
      ...wall.items,
      shape('bad-triangle', { shape: 'triangle', vertices: [{ x: 0, y: 0 }, { x: 50, y: 50 }] }),
    ];
    const bad = await saveWall(wall, badItems);
    expect(bad.statusCode).toBe(400);

    const tooFar = await saveWall(wall, [
      ...wall.items,
      shape('far-quad', {
        shape: 'quad',
        vertices: [
          { x: 0, y: 0 },
          { x: 600, y: 0 },
          { x: 100, y: 100 },
          { x: 0, y: 100 },
        ],
      }),
    ]);
    expect(tooFar.statusCode).toBe(400);

    const after = await getWall();
    expect(after.items.map((item: { id: string }) => item.id)).toEqual(before);
  });

  it('尺寸与线宽按范围校正，便签也能整圈旋转', async () => {
    const note = (
      await server.app.inject({ method: 'POST', url: '/api/notes', payload: { text: '旧物件仍在' } })
    ).json();
    const wall = await getWall();
    const items = [
      ...wall.items,
      shape('clamp-shape', {
        x: 0.2,
        y: 0.8,
        rotation: 0,
        width: 40,
        height: 0.1,
        lineWidth: 100,
        fillEnabled: false,
      }),
      {
        id: 'tilt-note',
        type: 'note',
        noteId: note.id,
        x: 0.6,
        y: 0.8,
        scale: 1,
        rotation: 90,
        zIndex: 20,
      },
    ];
    const put = await saveWall(wall, items);
    expect(put.statusCode).toBe(200);

    const saved = new Map(
      (put.json().items as Record<string, unknown>[]).map((item) => [item.id as string, item]),
    );
    expect(saved.get('clamp-shape')).toMatchObject({
      width: 40,
      height: 0.1,
      lineWidth: 24,
      fillEnabled: false,
    });
    // 便签与图形一样支持整圈旋转
    expect(saved.get('tilt-note')).toMatchObject({ rotation: 90 });

    // 旧墙面的便签与新图形可以一起落盘、一起重启恢复
    await server.close();
    server = await startServer(dir);
    const after = new Map(
      ((await getWall()).items as Record<string, unknown>[]).map((item) => [item.id as string, item]),
    );
    expect(after.get('tilt-note')).toMatchObject({ type: 'note', noteId: note.id, rotation: 90 });
    expect(after.get('clamp-shape')).toMatchObject({
      type: 'shape',
      shape: 'rect',
      width: 40,
      height: 0.1,
      lineWidth: 24,
    });
  });
});
