import { existsSync, readdirSync, type Dirent } from 'node:fs';
import path from 'node:path';
import { fontOption } from '../../shared/fonts.ts';

/**
 * 查找本机字体文件，供 PDF 导出嵌入实际使用的字体。
 * 只读系统字体目录，不打包分发任何字体文件；找不到就由调用方回退。
 */
export function systemFontDirs(env: NodeJS.ProcessEnv = process.env): string[] {
  const dirs: string[] = [];
  if (process.platform === 'win32') {
    const windir = env.WINDIR || env.SystemRoot || 'C:\\Windows';
    dirs.push(path.join(windir, 'Fonts'));
    const programFiles = env['ProgramFiles'] || 'C:\\Program Files';
    const programFilesX86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    for (const base of [programFiles, programFilesX86]) {
      for (const office of ['Microsoft Office\\root\\Office16', 'Microsoft Office\\root\\Office15']) {
        dirs.push(path.join(base, office, 'Fonts'));
      }
    }
  } else if (process.platform === 'darwin') {
    dirs.push('/System/Library/Fonts', '/Library/Fonts', path.join(env.HOME || '', 'Library/Fonts'));
  } else {
    dirs.push('/usr/share/fonts', '/usr/local/share/fonts', path.join(env.HOME || '', '.fonts'));
  }
  return dirs.filter((dir) => dir && existsSync(dir));
}

export interface FontFileResolver {
  (familyId: string): string | null;
}

/** 目录里可能带子目录，按小写文件名建索引；.ttc 字体集合无法可靠嵌入，跳过。 */
function indexDir(dir: string): Map<string, string> {
  const index = new Map<string, string>();
  const walk = (current: string, depth: number) => {
    if (depth > 2) return;
    let entries: Dirent<string>[] = [];
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
        continue;
      }
      const lower = entry.name.toLowerCase();
      if (!lower.endsWith('.ttf') && !lower.endsWith('.otf')) continue;
      if (!index.has(lower)) index.set(lower, full);
    }
  };
  walk(dir, 0);
  return index;
}

export function createFontResolver(dirs: string[] = systemFontDirs()): FontFileResolver {
  const indexes = dirs.map(indexDir);
  return (familyId: string) => {
    const option = fontOption(familyId);
    if (!option) return null;
    for (const file of option.files) {
      if (file.toLowerCase().endsWith('.ttc')) continue;
      const lower = file.toLowerCase();
      for (const index of indexes) {
        const found = index.get(lower);
        if (found) return found;
      }
    }
    return null;
  };
}
