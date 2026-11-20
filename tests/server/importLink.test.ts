import { existsSync, readdirSync, statSync } from 'node:fs';
import { link, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { linkOrCopy, type LinkFn } from '../../src/server/media/link.ts';
import { importPhotoFile } from '../../src/server/media/images.ts';
import {
  cleanupDir,
  makeJpeg,
  startServer,
  tempDir,
  uploadPhotos,
  waitJob,
  type TestServer,
} from './helpers.ts';

/** 统计目录下所有文件（用于确认去重后 originals 只多出一份）。 */
function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

/** Windows 上 ino 即文件索引；同一份数据的不同硬链接会得到同一个值。 */
function inoOf(file: string): bigint {
  return statSync(file, { bigint: true }).ino;
}

function nlinkOf(file: string): bigint {
  return statSync(file, { bigint: true }).nlink;
}

describe('硬链接复用原图', () => {
  let dataDir: string;
  let server: TestServer;

  beforeEach(async () => {
    dataDir = await tempDir('link-test-');
    server = await startServer(dataDir);
  });

  afterEach(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('同分区生成硬链接，删除源文件后数据目录里的照片仍可读取', async () => {
    const source = path.join(dataDir, 'source.jpg');
    const dest = path.join(dataDir, 'dest.jpg');
    const data = await makeJpeg();
    await writeFile(source, data);

    const outcome = await linkOrCopy(source, dest);
    expect(outcome.mode).toBe('link');
    expect(inoOf(dest)).toBe(inoOf(source));
    expect(nlinkOf(source)).toBe(2n);

    // 源文件删掉后，链接指向的数据仍然完整
    await unlink(source);
    expect(await readFile(dest)).toEqual(data);
  });

  it('链接失败（如跨分区 EXDEV）时回退复制，源文件不受影响', async () => {
    const source = path.join(dataDir, 'source.jpg');
    const dest = path.join(dataDir, 'dest.jpg');
    const data = await makeJpeg();
    await writeFile(source, data);

    const crossDevice: LinkFn = async () => {
      throw Object.assign(new Error('EXDEV: cross-device link not permitted'), { code: 'EXDEV' });
    };
    const outcome = await linkOrCopy(source, dest, crossDevice);

    expect(outcome.mode).toBe('copy');
    expect(outcome.reason).toBe('EXDEV');
    expect(inoOf(dest)).not.toBe(inoOf(source));
    expect(await readFile(dest)).toEqual(data);
    expect(await readFile(source)).toEqual(data);
  });

  it('导入时数据目录里的原图与上传临时文件共享同一份数据', async () => {
    const source = path.join(dataDir, 'upload.jpg');
    const data = await makeJpeg();
    await writeFile(source, data);
    const sourceIno = inoOf(source);

    const outcome = await importPhotoFile(server.store, source, 'upload.jpg', 'image/jpeg', data.length);

    expect(outcome.status).toBe('imported');
    expect(outcome.storage).toBe('link');
    expect(outcome.photo?.storage).toBe('link');

    const stored = server.store.originalAbs(outcome.photo!.originalPath);
    expect(inoOf(stored)).toBe(sourceIno);
    expect(await readFile(stored)).toEqual(data);
    // 上传临时文件已被导入流程清理，缩略图照常生成
    expect(existsSync(source)).toBe(false);
    for (const key of ['240', '640', '1600'] as const) {
      expect(existsSync(path.join(dataDir, ...outcome.photo!.thumbs[key].split('/')))).toBe(true);
    }
  });

  it('去重逻辑不变：同一内容只留一份原图', async () => {
    const data = await makeJpeg();
    const first = path.join(dataDir, 'first.jpg');
    const second = path.join(dataDir, 'second.jpg');
    await writeFile(first, data);
    await writeFile(second, data);

    const one = await importPhotoFile(server.store, first, 'first.jpg', 'image/jpeg', data.length);
    expect(one.status).toBe('imported');
    await server.store.update(['photos'], (draft) => {
      draft.photos.push(one.photo!);
    });

    const two = await importPhotoFile(server.store, second, 'second.jpg', 'image/jpeg', data.length);
    expect(two.status).toBe('duplicate');
    expect(two.photo?.id).toBe(one.photo?.id);

    expect(listFiles(path.join(dataDir, 'originals'))).toHaveLength(1);
  });

  it('删除照片只移除数据目录里的副本，用户原文件保持不变', async () => {
    const data = await makeJpeg();
    // 模拟真实场景：用户原图留在原处，浏览器上传产生一份临时副本
    const userOriginal = path.join(dataDir, 'user-photo.jpg');
    const uploadTemp = path.join(dataDir, 'upload-temp.jpg');
    await writeFile(userOriginal, data);
    await link(userOriginal, uploadTemp);

    const outcome = await importPhotoFile(server.store, uploadTemp, 'user-photo.jpg', 'image/jpeg', data.length);
    expect(outcome.status).toBe('imported');
    const photo = outcome.photo!;
    await server.store.update(['photos'], (draft) => {
      draft.photos.push(photo);
    });

    const stored = server.store.originalAbs(photo.originalPath);
    expect(inoOf(stored)).toBe(inoOf(userOriginal));

    const res = await server.app.inject({ method: 'DELETE', url: `/api/photos/${photo.id}` });
    expect(res.statusCode).toBe(200);

    expect(existsSync(stored)).toBe(false);
    expect(existsSync(userOriginal)).toBe(true);
    expect(await readFile(userOriginal)).toEqual(data);
    expect(server.store.state.photos.some((p) => p.id === photo.id)).toBe(false);
  });

  it('通过导入接口上传的照片在结果里能看到 storage = link', async () => {
    const data = await makeJpeg();
    const { jobId } = await uploadPhotos(server.app, [
      { filename: 'upload.jpg', contentType: 'image/jpeg', data },
    ]);
    const job = await waitJob(server.app, jobId);
    expect(job.status).toBe('done');
    expect(job.imported).toBe(1);

    const list = await server.app.inject({ method: 'GET', url: '/api/photos' });
    const items = list.json().items as { storage?: string; originalPath: string }[];
    expect(items).toHaveLength(1);
    expect(items[0].storage).toBe('link');
    expect(existsSync(path.join(dataDir, ...items[0].originalPath.split('/')))).toBe(true);
  });
});
