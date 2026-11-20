import archiver from 'archiver';
import { createWriteStream } from 'node:fs';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  stat,
  unlink,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import yauzl from 'yauzl';
import type { Store } from './store/store.ts';
import { StoreError } from './store/store.ts';
import { appSchema, albumFileSchema, calendarFileSchema, exhibitionFileSchema, locationFileSchema, noteFileSchema, photoFileSchema, stickerFileSchema, wallFileSchema } from '../shared/schemas.ts';
import { readJsonFile } from './store/atomic.ts';

const BACKUP_DIR = path.join(os.tmpdir(), 'memory-room-backups');

export interface BackupResult {
  fileId: string;
  fileName: string;
  filePath: string;
  bytes: number;
}

async function ensureBackupDir(): Promise<string> {
  await mkdir(BACKUP_DIR, { recursive: true });
  return BACKUP_DIR;
}

export async function cleanupOldBackups(): Promise<void> {
  const dir = await ensureBackupDir();
  const entries = await readdir(dir).catch(() => [] as string[]);
  const cutoff = Date.now() - 86_400_000;
  await Promise.all(
    entries.map(async (name) => {
      const file = path.join(dir, name);
      const info = await stat(file).catch(() => null);
      if (info && info.mtimeMs < cutoff) await unlink(file).catch(() => undefined);
    }),
  );
}

export function backupFilePath(fileId: string): string {
  if (!/^[a-f0-9-]+\.zip$/i.test(fileId)) {
    throw new StoreError('BAD_BACKUP_ID', '备份文件标识不合法', 400);
  }
  return path.join(BACKUP_DIR, fileId);
}

export async function exportBackup(store: Store): Promise<BackupResult> {
  const dir = await ensureBackupDir();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `影像记忆备份-${stamp}.zip`;
  const fileId = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}.zip`;
  const filePath = path.join(dir, fileId);

  await new Promise<void>((resolve, reject) => {
    const output = createWriteStream(filePath);
    const archive = archiver('zip', { zlib: { level: 1 } });
    output.on('close', () => resolve());
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);

    archive.file(store.paths.app, { name: 'app.json' });
    archive.directory(store.paths.library, 'library');
    archive.directory(store.paths.originals, 'originals');
    archive.directory(store.paths.thumbs, 'thumbs');
    archive.directory(store.paths.stickerFiles, 'stickers');
    void archive.finalize();
  });

  const info = await stat(filePath);
  return { fileId, fileName, filePath, bytes: info.size };
}

function openZip(zipPath: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
      if (err || !zipfile) reject(err ?? new Error('无法打开备份包'));
      else resolve(zipfile);
    });
  });
}

async function extractZip(zipPath: string, destDir: string): Promise<void> {
  await mkdir(destDir, { recursive: true });
  const zip = await openZip(zipPath);

  await new Promise<void>((resolve, reject) => {
    zip.on('error', reject);
    zip.on('end', () => resolve());
    zip.on('entry', (entry: yauzl.Entry) => {
      const target = path.resolve(destDir, entry.fileName);
      if (!target.startsWith(path.resolve(destDir) + path.sep)) {
        zip.close();
        reject(new Error('备份包包含非法路径'));
        return;
      }
      if (/\/$/.test(entry.fileName)) {
        mkdir(target, { recursive: true })
          .then(() => zip.readEntry())
          .catch(reject);
        return;
      }
      zip.openReadStream(entry, async (err, stream) => {
        if (err || !stream) {
          reject(err ?? new Error('读取备份条目失败'));
          return;
        }
        try {
          await mkdir(path.dirname(target), { recursive: true });
          const out = createWriteStream(target);
          stream.pipe(out);
          out.on('close', () => zip.readEntry());
          out.on('error', reject);
          stream.on('error', reject);
        } catch (e) {
          reject(e);
        }
      });
    });
    zip.readEntry();
  });
}

export interface RestoreResult {
  ok: true;
  rollbackDir: string;
  counts: { photos: number; notes: number; albums: number };
}

export async function restoreBackup(store: Store, zipPath: string): Promise<RestoreResult> {
  const parent = path.dirname(store.root);
  const staging = await mkdtemp(path.join(parent, '.memory-restore-'));
  const extracted = path.join(staging, 'data');

  try {
    await extractZip(zipPath, extracted);

    const app = await readJsonFile(path.join(extracted, 'app.json'), appSchema);
    if (!app.data) throw new Error(app.error ?? '备份包缺少 app.json');

    // 贴纸库是较新的数据文件，旧备份包里没有，缺失时按空库处理
    const stickerFile = path.join(extracted, 'library', 'stickers.json');
    const hasStickerFile = await stat(stickerFile).then(() => true, () => false);
    const checks = await Promise.all([
      readJsonFile(path.join(extracted, 'library', 'photos.json'), photoFileSchema),
      readJsonFile(path.join(extracted, 'library', 'notes.json'), noteFileSchema),
      readJsonFile(path.join(extracted, 'library', 'albums.json'), albumFileSchema),
      readJsonFile(path.join(extracted, 'library', 'locations.json'), locationFileSchema),
      readJsonFile(path.join(extracted, 'library', 'exhibitions.json'), exhibitionFileSchema),
      readJsonFile(path.join(extracted, 'library', 'wall.json'), wallFileSchema),
      readJsonFile(path.join(extracted, 'library', 'calendar.json'), calendarFileSchema),
      ...(hasStickerFile ? [readJsonFile(stickerFile, stickerFileSchema)] : []),
    ]);
    const bad = checks.filter((c) => !c.data);
    if (bad.length > 0) {
      throw new Error(`备份包数据文件校验失败：${bad.map((b) => b.error).join('；')}`);
    }

    const photos = checks[0].data!.photos;
    const missing = [];
    for (const photo of photos.slice(0, 200)) {
      const abs = path.join(extracted, ...photo.originalPath.split('/'));
      const info = await stat(abs).catch(() => null);
      if (!info) missing.push(photo.originalName);
    }
    if (missing.length > 0) {
      throw new Error(`备份包缺少照片原图：${missing.slice(0, 5).join('、')}`);
    }

    const rollbackDir = `${store.root}.rollback-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    await rename(store.root, rollbackDir);
    try {
      await rename(extracted, store.root);
    } catch (err) {
      await rename(rollbackDir, store.root);
      throw err;
    }

    await store.reloadFromDisk();

    return {
      ok: true,
      rollbackDir,
      counts: {
        photos: photos.length,
        notes: checks[1].data!.notes.length,
        albums: checks[2].data!.albums.length,
      },
    };
  } catch (err) {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    if (err instanceof StoreError) throw err;
    throw new StoreError('RESTORE_FAILED', `恢复失败：${(err as Error).message}`, 400);
  } finally {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
  }
}
