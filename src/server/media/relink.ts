import { createHash, randomUUID } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { access, link, readdir, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import type { Photo, PhotoRelinkResult } from '../../shared/types.ts';
import type { Store } from '../store/store.ts';
import type { LinkFn } from './link.ts';

export type RelinkResult = PhotoRelinkResult;

function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(`sha256:${hash.digest('hex')}`));
  });
}

function isInside(target: string, root: string): boolean {
  const normalize = (value: string) => (process.platform === 'win32' ? value.toLowerCase() : value);
  const t = normalize(path.resolve(target));
  const r = normalize(path.resolve(root));
  return t === r || t.startsWith(`${r}${path.sep}`);
}

interface ScanState {
  scanned: number;
  files: Map<number, string[]>;
}

/**
 * 递归收集文件夹里的普通文件，只保留大小与库里照片一致的文件，避免无谓地读取整盘。
 * 数据目录自身会被跳过：整理只在这里面替换，不把库里的文件当作原图。
 */
async function collectCandidates(dir: string, storeRoot: string, sizes: Set<number>, state: ScanState): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (isInside(abs, storeRoot)) continue;
      await collectCandidates(abs, storeRoot, sizes, state);
      continue;
    }
    if (!entry.isFile() || isInside(abs, storeRoot)) continue;
    state.scanned += 1;
    try {
      const info = await stat(abs);
      if (!sizes.has(info.size)) continue;
      const list = state.files.get(info.size) ?? [];
      list.push(abs);
      state.files.set(info.size, list);
    } catch {
      // 单个文件读不到不影响整体整理
    }
  }
}

/**
 * 把数据目录里已有的照片副本替换成指向用户原图的硬链接，回收重复占用的空间。
 *
 * 只处理内容哈希一致、大小一致且链接后仍可读取的照片；先建临时链接再原子替换，
 * 失败或中断都不会留下半成品，也不会改动用户的原始文件。
 */
export async function relinkPhotos(
  store: Store,
  folder: string,
  linkImpl: LinkFn = link,
): Promise<RelinkResult> {
  const photos = store.state.photos.filter((p) => !p.deletedAt);
  const result: RelinkResult = {
    scanned: 0,
    total: photos.length,
    converted: 0,
    notFound: 0,
    crossDevice: 0,
    failed: 0,
  };
  if (photos.length === 0) return result;

  const state: ScanState = { scanned: 0, files: new Map() };
  try {
    await collectCandidates(folder, store.root, new Set(photos.map((p) => p.fileSize)), state);
  } catch {
    result.notFound = photos.length;
    return result;
  }
  result.scanned = state.scanned;

  // 内容哈希 -> 原图路径；同一哈希只留第一份
  const sourceByHash = new Map<string, string>();
  for (const files of state.files.values()) {
    for (const file of files) {
      try {
        const hash = await sha256File(file);
        if (!sourceByHash.has(hash)) sourceByHash.set(hash, file);
      } catch {
        // 读不到的文件跳过
      }
    }
  }

  const convertedIds: string[] = [];
  for (const photo of photos) {
    const source = sourceByHash.get(photo.hash);
    if (!source) {
      result.notFound += 1;
      continue;
    }

    const stored = store.originalAbs(photo.originalPath);
    const temp = `${stored}.relink-${randomUUID()}.tmp`;
    try {
      const [sourceInfo, storedInfo] = await Promise.all([
        stat(source, { bigint: true }),
        stat(stored, { bigint: true }),
      ]);
      const expectedSize = BigInt(photo.fileSize);
      if (sourceInfo.size !== expectedSize || storedInfo.size !== expectedSize) {
        result.failed += 1;
        continue;
      }
      // 已经是同一份数据，不必再链一次
      if (sourceInfo.ino === storedInfo.ino) {
        convertedIds.push(photo.id);
        result.converted += 1;
        continue;
      }

      try {
        await linkImpl(source, temp);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'EXDEV') result.crossDevice += 1;
        else result.failed += 1;
        continue;
      }

      // 替换前再校验：大小一致、内容哈希一致
      const linkedInfo = await stat(temp);
      if (linkedInfo.size !== photo.fileSize || (await sha256File(temp)) !== photo.hash) {
        result.failed += 1;
        continue;
      }

      // 原子替换数据目录里的那份；源文件始终不动
      await rename(temp, stored);

      // 替换后校验：仍可读取，且确实是同一份数据（同一 inode / 文件索引）
      await access(stored, constants.R_OK);
      const after = await stat(stored, { bigint: true });
      if (after.size !== expectedSize || after.ino !== sourceInfo.ino) {
        result.failed += 1;
        continue;
      }

      convertedIds.push(photo.id);
      result.converted += 1;
    } catch {
      result.failed += 1;
    } finally {
      // 成功替换后 temp 已经不存在；失败时清掉临时链接，不留半成品
      await unlink(temp).catch(() => undefined);
    }
  }

  if (convertedIds.length > 0) {
    const ids = new Set(convertedIds);
    await store.update(['photos'], (draft) => {
      draft.photos = draft.photos.map((p) => (ids.has(p.id) ? ({ ...p, storage: 'link' } as Photo) : p));
    });
  }

  return result;
}
