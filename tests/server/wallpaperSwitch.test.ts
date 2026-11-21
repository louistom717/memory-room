import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cleanupDir,
  makeJpeg,
  startServer,
  tempDir,
  uploadPhotos,
  waitJob,
  type TestServer,
} from './helpers.ts';

async function importWallpaper(server: TestServer, filename: string, color: string) {
  const data = await makeJpeg(800, 600, color);
  const { jobId } = await uploadPhotos(server.app, [
    { filename, contentType: 'image/jpeg', data },
  ]);
  return waitJob(server.app, jobId);
}

describe('自定义壁纸连续更换', () => {
  let dataDir: string;
  let server: TestServer;

  beforeEach(async () => {
    dataDir = await tempDir('wallpaper-switch-');
    server = await startServer(dataDir);
  });

  afterEach(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('每次换图都落到本次选中的照片，重复导入也不会退回上一张', async () => {
    // 第一次选图：导入并设为壁纸
    const first = await importWallpaper(server, 'wallpaper-1.jpg', '#8a6f5a');
    expect(first.imported).toBe(1);
    const pickedFirst: string = first.photoIds[0];
    expect(pickedFirst).toBeTruthy();

    // 第二次换图：导入另一张新照片
    const second = await importWallpaper(server, 'wallpaper-2.jpg', '#3b5f8a');
    expect(second.imported).toBe(1);
    const pickedSecond: string = second.photoIds[0];
    expect(pickedSecond).not.toBe(pickedFirst);

    // 第三次换回第一张：内容已在库里，导入按重复处理，但仍要返回这张照片的 id
    const third = await importWallpaper(server, 'wallpaper-1-again.jpg', '#8a6f5a');
    expect(third.imported).toBe(0);
    expect(third.duplicates).toBe(1);
    expect(third.photoIds[0]).toBe(pickedFirst);
    expect(third.photoIds[0]).not.toBe(pickedSecond);

    // 旧实现取“最新导入的照片”，此刻仍是第二张，所以第三次换图会原地不动
    const home = (await server.app.inject({ method: 'GET', url: '/api/home' })).json();
    expect(home.recentPhotos[0].id).toBe(pickedSecond);
    expect(third.photoIds[0]).not.toBe(home.recentPhotos[0].id);
  });
});
