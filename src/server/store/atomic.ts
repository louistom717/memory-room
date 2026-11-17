import { copyFile, open, readFile, rename, unlink } from 'node:fs/promises';
import type { z } from 'zod';

export async function writeFileAtomic(file: string, contents: string | Buffer): Promise<void> {
  const tmp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 10)}`;
  const handle = await open(tmp, 'w');
  try {
    await handle.writeFile(contents);
    await handle.sync();
  } finally {
    await handle.close();
  }

  try {
    await copyFile(file, `${file}.bak`);
  } catch {
    // 首次写入没有旧文件，忽略
  }

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await rename(tmp, file);
      return;
    } catch (err) {
      lastError = err;
      await new Promise((resolve) => setTimeout(resolve, 80 * (attempt + 1)));
    }
  }
  try {
    await unlink(tmp);
  } catch {
    // ignore
  }
  throw new Error(`写入失败：${file}（${(lastError as Error)?.message ?? 'unknown'}）`);
}

export async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  await writeFileAtomic(file, JSON.stringify(data, null, 2));
}

export interface ReadResult<T> {
  data: T | null;
  recoveredFromBackup: boolean;
  error: string | null;
}

export async function readJsonFile<T>(
  file: string,
  schema: z.ZodType<T>,
): Promise<ReadResult<T>> {
  const attempt = async (target: string): Promise<T> => {
    const raw = await readFile(target, 'utf8');
    return schema.parse(JSON.parse(raw));
  };

  try {
    return { data: await attempt(file), recoveredFromBackup: false, error: null };
  } catch (primary) {
    const primaryMissing = (primary as NodeJS.ErrnoException)?.code === 'ENOENT';
    try {
      const data = await attempt(`${file}.bak`);
      return { data, recoveredFromBackup: true, error: `主文件损坏，已从 .bak 恢复：${file}` };
    } catch (backupError) {
      const backupMissing = (backupError as NodeJS.ErrnoException)?.code === 'ENOENT';
      if (primaryMissing && backupMissing) {
        return { data: null, recoveredFromBackup: false, error: null };
      }
      if (primaryMissing) {
        return { data: null, recoveredFromBackup: false, error: null };
      }
      return {
        data: null,
        recoveredFromBackup: false,
        error: `数据文件无法解析：${file}（${(primary as Error).message}）`,
      };
    }
  }
}
