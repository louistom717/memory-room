/**
 * 打增量包 / 全量包。
 *
 * 用法：
 *   npx tsx scripts/package-release.ts incremental
 *   npx tsx scripts/package-release.ts full
 *
 * 常用参数：
 *   --out <zip>          输出路径（默认 release/增量-<时间>-<提交>.zip）
 *   --dist <dir>         前端产物目录（默认 dist）
 *   --dist-server <dir>  服务端产物目录（默认 dist-server）
 *   --base <dir>         全量包的骨架目录，默认 Version2.7（提供 node_modules / package.json / 启动.bat）
 *   --no-updater         增量包不放 更新.bat
 *   --no-build           不重新构建，直接使用现有 dist / dist-server
 *
 * 约定：
 *   - 增量包固定为 <包名>/dist + <包名>/dist-server + <包名>/更新.bat，二者缺一直接报错；
 *   - zip 内文件名一律 GBK 编码、不设置 UTF-8 标志，与已交付的 Version2.7.zip 保持一致；
 *   - 不打包 data、照片、随笔、日志等个人数据。
 */
import { execFileSync } from 'node:child_process';
import { mkdir, open, readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import iconv from 'iconv-lite';
import { updaterBatText } from './update-bat.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INCREMENTAL_PREFIX = '更新';

/** 应用目录下的个人数据 / 运行期目录，任何模式下都不能进包。 */
const PERSONAL_NAMES = new Set(['data', 'photos', 'originals', 'thumbs', '.trash', '随笔', 'backups', 'logs']);

/** 全量包从骨架目录复制时额外跳过的生成物与压缩包。 */
const FULL_SKIP_TOP = new Set(['dist', 'dist-server']);

export interface ZipEntrySource {
  /** zip 内路径，使用 / 分隔 */
  name: string;
  /** 来自磁盘文件 */
  file?: string;
  /** 或直接来自内存 */
  data?: Buffer;
  /** 文件时间，默认取文件 mtime 或当前时间 */
  mtime?: Date;
}

export interface EntryOptions {
  distDir: string;
  distServerDir: string;
}

export interface FullOptions extends EntryOptions {
  baseDir: string;
  /** 包内顶层目录名，默认取骨架目录名 */
  prefix?: string;
}

export interface ZipStats {
  fileCount: number;
  compressedBytes: number;
  rawBytes: number;
  outPath: string;
}

async function assertDirectory(dir: string, label: string): Promise<void> {
  let info;
  try {
    info = await stat(dir);
  } catch {
    throw new Error(`找不到${label}目录：${dir}（先运行 npm run build && npm run build:server）`);
  }
  if (!info.isDirectory()) throw new Error(`${label}不是目录：${dir}`);
}

async function assertFile(file: string, label: string): Promise<void> {
  let info;
  try {
    info = await stat(file);
  } catch {
    throw new Error(`缺少${label}：${file}`);
  }
  if (!info.isFile()) throw new Error(`${label}不是文件：${file}`);
}

/** 只按一级目录名过滤个人数据；node_modules 里同名的子目录不受影响。 */
export function isPersonalEntry(name: string): boolean {
  const segments = name.split('/');
  if (segments.length < 2) return false;
  const top = segments[1].toLowerCase();
  return PERSONAL_NAMES.has(top);
}

export function assertNoPersonalData(entries: ZipEntrySource[]): void {
  const bad = entries.find((entry) => isPersonalEntry(entry.name));
  if (bad) throw new Error(`包里出现了个人数据：${bad.name}`);
}

/** 增量包必须成对提供 dist 与 dist-server，不允许只出 dist。 */
export function assertPaired(entries: ZipEntrySource[], prefix: string): void {
  const names = entries.map((entry) => entry.name);
  const hasDist = names.some((name) => name.startsWith(`${prefix}/dist/`));
  const hasServer = names.some((name) => name.startsWith(`${prefix}/dist-server/`));
  if (!hasDist || !hasServer) {
    throw new Error(`增量包必须同时包含 ${prefix}/dist 与 ${prefix}/dist-server，不能只出其中一半`);
  }
}

/** 递归收集文件；跳过个人数据一级目录与日志文件。 */
export async function collectFiles(root: string, zipPrefix: string, skipTop: ReadonlySet<string> = new Set()): Promise<ZipEntrySource[]> {
  const entries: ZipEntrySource[] = [];
  const walk = async (dir: string, rel: string): Promise<void> => {
    const children = await readdir(dir, { withFileTypes: true });
    children.sort((a, b) => a.name.localeCompare(b.name));
    for (const child of children) {
      const childRel = rel ? `${rel}/${child.name}` : child.name;
      const full = path.join(dir, child.name);
      if (!rel) {
        const top = child.name.toLowerCase();
        if (skipTop.has(top) || PERSONAL_NAMES.has(top)) continue;
        // 应用目录里的旧交付 zip / 备份 zip 不进新包。
        if (top.endsWith('.zip')) continue;
      }
      if (child.isDirectory()) {
        await walk(full, childRel);
        continue;
      }
      if (!child.isFile()) continue;
      if (/\.log$/i.test(child.name)) continue;
      entries.push({ name: `${zipPrefix}/${childRel}`, file: full });
    }
  };
  await walk(root, '');
  return entries;
}

/** 增量包内容：dist + dist-server（+ 更新.bat），并做成对校验。 */
export async function createIncrementalEntries(
  options: EntryOptions & { includeUpdater?: boolean },
): Promise<ZipEntrySource[]> {
  const distDir = path.resolve(options.distDir);
  const distServerDir = path.resolve(options.distServerDir);
  await assertDirectory(distDir, 'dist');
  await assertDirectory(distServerDir, 'dist-server');
  await assertFile(path.join(distDir, 'index.html'), 'dist/index.html');
  await assertFile(path.join(distServerDir, 'server', 'index.js'), 'dist-server/server/index.js');

  const entries = [
    ...(await collectFiles(distDir, `${INCREMENTAL_PREFIX}/dist`)),
    ...(await collectFiles(distServerDir, `${INCREMENTAL_PREFIX}/dist-server`)),
  ];
  if (options.includeUpdater !== false) {
    entries.push({
      name: `${INCREMENTAL_PREFIX}/更新.bat`,
      data: iconv.encode(updaterBatText(), 'gbk'),
      mtime: new Date(),
    });
  }
  assertPaired(entries, INCREMENTAL_PREFIX);
  assertNoPersonalData(entries);
  return entries;
}

/** 全量包内容：骨架目录（node_modules / package.json / 启动.bat 等）+ 当前 dist / dist-server。 */
export async function createFullEntries(options: FullOptions): Promise<ZipEntrySource[]> {
  const baseDir = path.resolve(options.baseDir);
  const distDir = path.resolve(options.distDir);
  const distServerDir = path.resolve(options.distServerDir);
  const prefix = options.prefix ?? path.basename(baseDir);

  await assertDirectory(baseDir, '全量包骨架');
  await assertFile(path.join(baseDir, '启动.bat'), '骨架目录里的 启动.bat');
  await assertFile(path.join(baseDir, 'package.json'), '骨架目录里的 package.json');
  await assertDirectory(path.join(baseDir, 'node_modules'), '骨架目录里的 node_modules');
  await assertDirectory(distDir, 'dist');
  await assertDirectory(distServerDir, 'dist-server');
  await assertFile(path.join(distDir, 'index.html'), 'dist/index.html');
  await assertFile(path.join(distServerDir, 'server', 'index.js'), 'dist-server/server/index.js');

  const entries = await collectFiles(baseDir, prefix, FULL_SKIP_TOP);
  entries.push(...(await collectFiles(distDir, `${prefix}/dist`)));
  entries.push(...(await collectFiles(distServerDir, `${prefix}/dist-server`)));
  assertPaired(entries, prefix);
  assertNoPersonalData(entries);
  return entries;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ data[i]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(mtime: Date): { time: number; date: number } {
  const year = Math.min(2107, Math.max(1980, mtime.getFullYear()));
  const date = ((year - 1980) << 9) | ((mtime.getMonth() + 1) << 5) | mtime.getDate();
  const time =
    (mtime.getHours() << 11) | (mtime.getMinutes() << 5) | Math.floor(mtime.getSeconds() / 2);
  return { time, date };
}

interface CentralRecord {
  name: Buffer;
  crc: number;
  compressedSize: number;
  rawSize: number;
  method: number;
  time: number;
  date: number;
  offset: number;
}

/**
 * 写 GBK 文件名、不置 UTF-8 标志的 zip。
 * 只为交付包服务：单文件不超过 4 GB，不生成 zip64。
 */
export async function writeGbKZip(outPath: string, entries: ZipEntrySource[]): Promise<ZipStats> {
  await mkdir(path.dirname(outPath), { recursive: true });
  const handle = await open(outPath, 'w');
  const records: CentralRecord[] = [];
  let offset = 0;
  let compressedBytes = 0;
  let rawBytes = 0;
  try {
    for (const entry of entries) {
      const name = iconv.encode(entry.name, 'gbk');
      const data = entry.data ?? (await readFile(entry.file as string));
      const mtime = entry.mtime ?? (entry.file ? (await stat(entry.file)).mtime : new Date());
      const { time, date } = dosDateTime(mtime);
      const compressed = deflateRawSync(data, { level: 6 });
      // 压缩反而变大时按存储处理，避免无意义的膨胀。
      const method = compressed.length < data.length ? 8 : 0;
      const body = method === 8 ? compressed : data;
      if (data.length > 0xffffffff || body.length > 0xffffffff) {
        throw new Error(`文件超过 4 GB，当前脚本不生成 zip64：${entry.name}`);
      }
      const crc = crc32(data);
      const localOffset = offset;

      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(0, 6); // 不置 UTF-8 标志
      local.writeUInt16LE(method, 8);
      local.writeUInt16LE(time, 10);
      local.writeUInt16LE(date, 12);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(body.length, 18);
      local.writeUInt32LE(data.length, 22);
      local.writeUInt16LE(name.length, 26);
      local.writeUInt16LE(0, 28);
      await handle.write(local, 0, local.length, offset);
      offset += local.length;
      await handle.write(name, 0, name.length, offset);
      offset += name.length;
      await handle.write(body, 0, body.length, offset);
      offset += body.length;

      records.push({ name, crc, compressedSize: body.length, rawSize: data.length, method, time, date, offset: localOffset });
      compressedBytes += body.length;
      rawBytes += data.length;
    }

    const centralStart = offset;
    for (const record of records) {
      const header = Buffer.alloc(46);
      header.writeUInt32LE(0x02014b50, 0);
      header.writeUInt16LE(20, 4);
      header.writeUInt16LE(20, 6);
      header.writeUInt16LE(0, 8); // 不置 UTF-8 标志
      header.writeUInt16LE(record.method, 10);
      header.writeUInt16LE(record.time, 12);
      header.writeUInt16LE(record.date, 14);
      header.writeUInt32LE(record.crc, 16);
      header.writeUInt32LE(record.compressedSize, 20);
      header.writeUInt32LE(record.rawSize, 24);
      header.writeUInt16LE(record.name.length, 28);
      header.writeUInt16LE(0, 30);
      header.writeUInt16LE(0, 32);
      header.writeUInt16LE(0, 34);
      header.writeUInt16LE(0, 36);
      header.writeUInt32LE(0, 38);
      header.writeUInt32LE(record.offset, 42);
      await handle.write(header, 0, header.length, offset);
      offset += header.length;
      await handle.write(record.name, 0, record.name.length, offset);
      offset += record.name.length;
    }

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(records.length, 8);
    eocd.writeUInt16LE(records.length, 10);
    eocd.writeUInt32LE(offset - centralStart, 12);
    eocd.writeUInt32LE(centralStart, 16);
    eocd.writeUInt16LE(0, 20);
    await handle.write(eocd, 0, eocd.length, offset);
  } finally {
    await handle.close();
  }
  return { fileCount: records.length, compressedBytes, rawBytes, outPath };
}

function stamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function gitHash(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return 'nogit';
  }
}

function parseArgs(argv: string[]): {
  mode: 'incremental' | 'full';
  out?: string;
  dist: string;
  distServer: string;
  base: string;
  includeUpdater: boolean;
  build: boolean;
} {
  const mode = argv[0];
  if (mode !== 'incremental' && mode !== 'full') {
    throw new Error('用法：tsx scripts/package-release.ts <incremental|full> [--out zip] [--base dir] [--no-updater] [--no-build]');
  }
  const result: {
    mode: 'incremental' | 'full';
    out?: string;
    dist: string;
    distServer: string;
    base: string;
    includeUpdater: boolean;
    build: boolean;
  } = {
    mode,
    out: undefined,
    dist: 'dist',
    distServer: 'dist-server',
    base: 'Version2.7',
    includeUpdater: true,
    build: true,
  };
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--no-updater') result.includeUpdater = false;
    else if (arg === '--no-build') result.build = false;
    else if (arg === '--out') result.out = argv[++i];
    else if (arg === '--base') result.base = argv[++i];
    else if (arg === '--dist') result.dist = argv[++i];
    else if (arg === '--dist-server') result.distServer = argv[++i];
    else throw new Error(`无法识别的参数：${arg}`);
  }
  if (!result.out) {
    const label = mode === 'incremental' ? '增量' : '全量';
    result.out = path.join('release', `${label}-${stamp()}-${gitHash()}.zip`);
  }
  return result;
}

async function runBuild(dist: string, distServer: string): Promise<void> {
  if (path.resolve(dist) !== path.join(ROOT, 'dist') || path.resolve(distServer) !== path.join(ROOT, 'dist-server')) {
    console.log('使用自定义产物目录，跳过构建。');
    return;
  }
  console.log('构建前端（vite build）...');
  execFileSync(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  console.log('构建服务端（tsc -p tsconfig.server.json）...');
  await rm(path.join(ROOT, 'dist-server'), { recursive: true, force: true });
  execFileSync(process.execPath, [path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.server.json'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

function formatBytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export async function main(argv = process.argv.slice(2)): Promise<ZipStats> {
  const args = parseArgs(argv);
  const dist = path.resolve(ROOT, args.dist);
  const distServer = path.resolve(ROOT, args.distServer);
  if (args.build) await runBuild(dist, distServer);

  const entries =
    args.mode === 'incremental'
      ? await createIncrementalEntries({ distDir: dist, distServerDir: distServer, includeUpdater: args.includeUpdater })
      : await createFullEntries({
          distDir: dist,
          distServerDir: distServer,
          baseDir: path.resolve(ROOT, args.base),
        });

  const outPath = path.resolve(ROOT, args.out as string);
  const stats = await writeGbKZip(outPath, entries);
  console.log('');
  console.log(`已生成${args.mode === 'incremental' ? '增量' : '全量'}包：${outPath}`);
  console.log(`文件数：${stats.fileCount}`);
  console.log(`压缩后：${formatBytes(stats.compressedBytes)}（原始 ${formatBytes(stats.rawBytes)}）`);
  return stats;
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
