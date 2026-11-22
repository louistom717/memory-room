import path from 'node:path';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import iconv from 'iconv-lite';
import yauzl, { type Entry, type ZipFile } from 'yauzl';
import {
  assertPaired,
  createFullEntries,
  createIncrementalEntries,
  writeGbKZip,
} from '../../scripts/package-release.ts';
import { updaterBatText } from '../../scripts/update-bat.ts';

const temps: string[] = [];

async function makeTemp(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

async function put(root: string, rel: string, content = 'x'): Promise<void> {
  const file = path.join(root, ...rel.split('/'));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
}

function readZip(file: string): Promise<Array<{ name: Buffer; flag: number; content: Buffer }>> {
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true, decodeStrings: false }, (error, zip: ZipFile | undefined) => {
      if (error || !zip) {
        reject(error ?? new Error('无法打开 zip'));
        return;
      }
      const entries: Array<{ name: Buffer; flag: number; content: Buffer }> = [];
      zip.on('entry', (entry: Entry) => {
        const name = entry.fileName as unknown as Buffer;
        if (name.toString('latin1').endsWith('/')) {
          zip.readEntry();
          return;
        }
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) {
            reject(streamError ?? new Error('无法读取条目'));
            return;
          }
          const chunks: Buffer[] = [];
          stream.on('data', (chunk: Buffer) => chunks.push(chunk));
          stream.on('end', () => {
            entries.push({ name, flag: entry.generalPurposeBitFlag, content: Buffer.concat(chunks) });
            zip.readEntry();
          });
          stream.on('error', reject);
        });
      });
      zip.on('end', () => resolve(entries));
      zip.on('error', reject);
      zip.readEntry();
    });
  });
}

/** 造一套最小的 dist / dist-server，并塞入个人数据验证会被排除。 */
async function makeArtifacts(): Promise<{ dist: string; distServer: string }> {
  const root = await makeTemp('memory-release-');
  const dist = path.join(root, 'dist');
  const distServer = path.join(root, 'dist-server');
  await put(dist, 'index.html', '<html></html>');
  await put(dist, 'assets/app.js', 'console.log(1)');
  await put(dist, 'data/secret.json', '{"private":true}');
  await put(dist, 'photos/me.jpg', 'jpeg');
  await put(dist, '随笔/note.txt', 'note');
  await put(dist, 'debug.log', 'log');
  await put(distServer, 'server/index.js', 'export {};');
  return { dist, distServer };
}

afterEach(async () => {
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('增量包内容', () => {
  it('dist 与 dist-server 成对出现，附带 GBK 的 更新.bat', async () => {
    const { dist, distServer } = await makeArtifacts();
    const entries = await createIncrementalEntries({ distDir: dist, distServerDir: distServer });
    const names = entries.map((entry) => entry.name);

    expect(names).toContain('更新/dist/index.html');
    expect(names).toContain('更新/dist-server/server/index.js');
    expect(names).toContain('更新/更新.bat');
    expect(names.some((name) => name.startsWith('更新/dist/data/'))).toBe(false);
    expect(names.some((name) => name.startsWith('更新/dist/photos/'))).toBe(false);
    expect(names.some((name) => name.startsWith('更新/dist/随笔/'))).toBe(false);
    expect(names.some((name) => name.endsWith('.log'))).toBe(false);
  });

  it('缺 dist-server 时直接报错，不允许只出 dist', async () => {
    const { dist } = await makeArtifacts();
    await expect(
      createIncrementalEntries({ distDir: dist, distServerDir: path.join(dist, 'nope') }),
    ).rejects.toThrow(/dist-server/);
    expect(() => assertPaired([{ name: '更新/dist/index.html' }], '更新')).toThrow(/成对|同时包含/);
  });

  it('可显式关闭 更新.bat', async () => {
    const { dist, distServer } = await makeArtifacts();
    const entries = await createIncrementalEntries({
      distDir: dist,
      distServerDir: distServer,
      includeUpdater: false,
    });
    expect(entries.some((entry) => entry.name.endsWith('更新.bat'))).toBe(false);
  });
});

describe('全量包内容', () => {
  it('复制骨架目录的 node_modules / 启动.bat / package.json，并换成本次 dist', async () => {
    const { dist, distServer } = await makeArtifacts();
    const base = await makeTemp('memory-base-');
    await put(base, '启动.bat', '@echo off');
    await put(base, 'package.json', '{"name":"memory-room"}');
    await put(base, 'node_modules/fastify/package.json', '{}');
    await put(base, 'runtime/node.exe', 'exe');
    await put(base, 'data/app.json', '{"private":true}');
    await put(base, 'dist/old.js', 'old');
    await put(base, 'Version2.7.zip', 'zip');

    const entries = await createFullEntries({ distDir: dist, distServerDir: distServer, baseDir: base, prefix: 'MemoryRoom' });
    const names = entries.map((entry) => entry.name);

    expect(names).toContain('MemoryRoom/启动.bat');
    expect(names).toContain('MemoryRoom/package.json');
    expect(names).toContain('MemoryRoom/node_modules/fastify/package.json');
    expect(names).toContain('MemoryRoom/runtime/node.exe');
    expect(names).toContain('MemoryRoom/dist/index.html');
    expect(names).toContain('MemoryRoom/dist-server/server/index.js');
    expect(names).not.toContain('MemoryRoom/dist/old.js');
    expect(names.some((name) => name.startsWith('MemoryRoom/data/'))).toBe(false);
    expect(names.some((name) => name.endsWith('.zip'))).toBe(false);
  });

  it('骨架目录缺 node_modules 时报错', async () => {
    const { dist, distServer } = await makeArtifacts();
    const base = await makeTemp('memory-base-broken-');
    await put(base, '启动.bat', '@echo off');
    await put(base, 'package.json', '{}');
    await expect(
      createFullEntries({ distDir: dist, distServerDir: distServer, baseDir: base, prefix: 'MemoryRoom' }),
    ).rejects.toThrow(/node_modules/);
  });
});

describe('GBK zip 输出', () => {
  it('文件名用 GBK 编码且不置 UTF-8 标志，内容可还原', async () => {
    const root = await makeTemp('memory-zip-');
    const zipPath = path.join(root, 'out.zip');
    const bat = updaterBatText();
    const stats = await writeGbKZip(zipPath, [
      { name: '更新/更新.bat', data: iconv.encode(bat, 'gbk'), mtime: new Date() },
      { name: '更新/dist/index.html', data: Buffer.from('<html>中文</html>', 'utf8') },
    ]);

    expect(stats.fileCount).toBe(2);
    expect(stats.rawBytes).toBeGreaterThan(0);

    const entries = await readZip(zipPath);
    const names = entries.map((entry) => entry.name);
    expect(names).toContainEqual(iconv.encode('更新/更新.bat', 'gbk'));
    expect(names).toContainEqual(iconv.encode('更新/dist/index.html', 'gbk'));
    for (const entry of entries) {
      expect(entry.flag & 0x800).toBe(0);
    }

    const batEntry = entries.find((entry) => entry.name.equals(iconv.encode('更新/更新.bat', 'gbk')));
    expect(batEntry).toBeTruthy();
    const decoded = iconv.decode(batEntry?.content as Buffer, 'gbk');
    expect(decoded).toContain('@echo off');
    expect(decoded).toContain('启动.bat');
    expect(decoded).toContain('robocopy');
    expect(decoded).toContain('dist-server');
    // 用 UTF-8 解码会变乱码，说明确实写成了 GBK 字节。
    expect(batEntry?.content.toString('utf8')).not.toBe(decoded);
  });
});
