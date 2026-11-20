import { existsSync, readdirSync, statSync } from 'node:fs';
import { appendFile, link, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { importPhotoFile } from '../../src/server/media/images.ts';
import { relinkPhotos } from '../../src/server/media/relink.ts';
import type { LinkFn } from '../../src/server/media/link.ts';
import type { Photo } from '../../src/shared/types.ts';
import { cleanupDir, makeJpeg, startServer, tempDir, type TestServer } from './helpers.ts';

function inoOf(file: string): bigint {
  return statSync(file, { bigint: true }).ino;
}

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

describe('把已导入的照片整理为硬链接', () => {
  let dataDir: string;
  let sourceDir: string;
  let server: TestServer;

  beforeEach(async () => {
    dataDir = await tempDir('relink-test-');
    sourceDir = await tempDir('relink-source-');
    server = await startServer(dataDir);
  });

  afterEach(async () => {
    await server.close();
    await cleanupDir(dataDir);
    await cleanupDir(sourceDir);
  });

  /** 走真实导入流程写入数据目录，再落盘到 store（与导入接口一致）。 */
  const importPhoto = async (name: string, data: Buffer): Promise<Photo> => {
    const dir = path.join(dataDir, 'tmp');
    await mkdir(dir, { recursive: true });
    const temp = path.join(dir, name);
    await writeFile(temp, data);
    const outcome = await importPhotoFile(server.store, temp, name, 'image/jpeg', data.length);
    if (outcome.status !== 'imported' || !outcome.photo) {
      throw new Error(`导入失败：${outcome.status} ${outcome.reason ?? ''}`);
    }
    const photo = outcome.photo;
    await server.store.update(['photos'], (draft) => {
      draft.photos.push(photo);
    });
    return photo;
  };

  const relink = (folder: string) =>
    server.app.inject({ method: 'POST', url: '/api/photos/relink', payload: { folder } });

  it('哈希匹配后替换为硬链接，内容不变、缩略图照常可读', async () => {
    const data = await makeJpeg(800, 600, '#3a6f8a');
    const photo = await importPhoto('photo.jpg', data);
    const stored = server.store.originalAbs(photo.originalPath);
    const copyIno = inoOf(stored);

    const sourceFile = path.join(sourceDir, 'IMG_0001.jpg');
    await writeFile(sourceFile, data);

    const res = await relink(sourceDir);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      total: 1,
      scanned: 1,
      converted: 1,
      notFound: 0,
      crossDevice: 0,
      failed: 0,
    });

    // 数据目录里的那份和原图是同一份数据，原图未被改动
    expect(inoOf(stored)).toBe(inoOf(sourceFile));
    expect(inoOf(stored)).not.toBe(copyIno);
    expect(await readFile(stored)).toEqual(data);
    expect(await readFile(sourceFile)).toEqual(data);

    const saved = server.store.state.photos.find((p) => p.id === photo.id)!;
    expect(saved.storage).toBe('link');

    const thumb = await server.app.inject({ method: 'GET', url: `/media/thumb/${photo.id}/240` });
    expect(thumb.statusCode).toBe(200);
  });

  it('跨分区跳过：保持副本原样，也不留临时文件', async () => {
    const data = await makeJpeg(800, 600, '#8a3a6f');
    const photo = await importPhoto('photo.jpg', data);
    const stored = server.store.originalAbs(photo.originalPath);
    const before = inoOf(stored);

    await writeFile(path.join(sourceDir, 'IMG_0002.jpg'), data);

    const crossDevice: LinkFn = async () => {
      throw Object.assign(new Error('EXDEV: cross-device link not permitted'), { code: 'EXDEV' });
    };
    const result = await relinkPhotos(server.store, sourceDir, crossDevice);

    expect(result).toMatchObject({ total: 1, converted: 0, notFound: 0, crossDevice: 1, failed: 0 });
    expect(inoOf(stored)).toBe(before);
    expect(listFiles(path.join(dataDir, 'originals')).some((file) => file.includes('.relink-'))).toBe(false);
  });

  it('找不到原图的照片保持不动', async () => {
    const data = await makeJpeg(800, 600, '#6f8a3a');
    const photo = await importPhoto('photo.jpg', data);
    const stored = server.store.originalAbs(photo.originalPath);
    const before = inoOf(stored);

    await writeFile(path.join(sourceDir, 'other.jpg'), await makeJpeg(640, 480, '#222222'));

    const res = await relink(sourceDir);
    expect(res.json()).toMatchObject({ total: 1, converted: 0, notFound: 1, crossDevice: 0, failed: 0 });
    expect(inoOf(stored)).toBe(before);
  });

  it('校验失败时不改动原文件，也不替换副本', async () => {
    const data = await makeJpeg(800, 600, '#5555aa');
    const photo = await importPhoto('photo.jpg', data);
    const stored = server.store.originalAbs(photo.originalPath);
    // 让数据目录里的副本大小与记录不一致，触发替换前校验失败
    await appendFile(stored, Buffer.from([0]));
    const copyIno = inoOf(stored);
    const copySize = statSync(stored).size;

    const sourceFile = path.join(sourceDir, 'IMG_0003.jpg');
    await writeFile(sourceFile, data);

    const res = await relink(sourceDir);
    expect(res.json()).toMatchObject({ total: 1, converted: 0, notFound: 0, crossDevice: 0, failed: 1 });

    expect(inoOf(stored)).toBe(copyIno);
    expect(statSync(stored).size).toBe(copySize);
    expect(await readFile(sourceFile)).toEqual(data);
  });

  it('批量整理的分类统计正确', async () => {
    const dataA = await makeJpeg(800, 600, '#aa3333');
    const dataB = await makeJpeg(640, 480, '#33aa33');
    const dataC = await makeJpeg(400, 300, '#3333aa');
    const photoA = await importPhoto('a.jpg', dataA);
    const photoB = await importPhoto('b.jpg', dataB);
    await importPhoto('c.jpg', dataC);
    // 模拟旧副本，便于确认转换后的状态真的写进了数据
    await server.store.update(['photos'], (draft) => {
      draft.photos = draft.photos.map((p) => ({ ...p, storage: undefined }));
    });

    await writeFile(path.join(sourceDir, 'match-a.jpg'), dataA);
    await writeFile(path.join(sourceDir, 'cross-b.jpg'), dataB);

    const partiallyCross: LinkFn = async (source, dest) => {
      if (path.basename(source).startsWith('cross-')) {
        throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' });
      }
      await link(source, dest);
    };
    const result = await relinkPhotos(server.store, sourceDir, partiallyCross);

    expect(result).toMatchObject({
      total: 3,
      scanned: 2,
      converted: 1,
      notFound: 1,
      crossDevice: 1,
      failed: 0,
    });

    const states = new Map(server.store.state.photos.map((p) => [p.id, p.storage]));
    expect(states.get(photoA.id)).toBe('link');
    expect(states.get(photoB.id)).toBeUndefined();
  });

  it('文件夹不存在时返回 400', async () => {
    const res = await relink(path.join(sourceDir, 'missing'));
    expect(res.statusCode).toBe(400);
  });
});
