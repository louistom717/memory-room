import { copyFile, link } from 'node:fs/promises';

/** 数据目录里这张照片是怎么放进去的：link = 硬链接复用原文件，copy = 复制了一份 */
export type StorageMode = 'link' | 'copy';

export interface LinkOutcome {
  mode: StorageMode;
  /** 回退复制时的原因（跨分区、文件系统不支持、权限不足等），便于排查 */
  reason?: string;
}

export type LinkFn = (source: string, dest: string) => Promise<void>;

/**
 * 优先把源文件硬链接到数据目录；硬链接失败时自动回退为复制。
 * 两种方式都不会改动源文件内容；link 模式下两者共享同一份磁盘数据。
 */
export async function linkOrCopy(
  source: string,
  dest: string,
  linkImpl: LinkFn = link,
): Promise<LinkOutcome> {
  try {
    await linkImpl(source, dest);
    return { mode: 'link' };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    await copyFile(source, dest);
    return { mode: 'copy', reason: code ?? (err as Error).message };
  }
}
