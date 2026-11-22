import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import iconv from 'iconv-lite';
import { updaterBatText } from '../../scripts/update-bat.ts';

const temps: string[] = [];
const itWin = process.platform === 'win32' ? it : it.skip;

async function makeTemp(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

async function put(root: string, rel: string, content = 'x'): Promise<string> {
  const file = path.join(root, ...rel.split('/'));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
  return file;
}

/** 与打包脚本一致：更新.bat 以 GBK 写盘。 */
async function writeUpdater(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, '更新.bat'), iconv.encode(updaterBatText(), 'gbk'));
}

function runUpdater(dir: string): { status: number | null; output: string } {
  const result = spawnSync('cmd', ['/c', '更新.bat'], {
    cwd: dir,
    env: { ...process.env, MEMORY_UPDATE_NO_PROMPT: '1' },
    encoding: 'buffer',
  });
  const output = iconv.decode(result.stdout ?? Buffer.alloc(0), 'gbk') + iconv.decode(result.stderr ?? Buffer.alloc(0), 'gbk');
  return { status: result.status, output };
}

afterEach(async () => {
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('更新.bat 内容', () => {
  it('使用 CRLF，并包含占用、缺失目标与成对校验提示', async () => {
    const text = updaterBatText();
    expect(text).toContain('\r\n');
    expect(text).not.toMatch(/[^\r]\n/);
    expect(text).toContain('上一层目录没有找到 启动.bat');
    expect(text).toContain('应用正在运行，文件被占用');
    expect(text).toContain('缺少 dist-server');
    expect(text).toContain('现在启动应用吗');
  });

  it('整份脚本可以无损编码成 GBK', () => {
    const text = updaterBatText();
    const encoded = iconv.encode(text, 'gbk');
    expect(iconv.decode(encoded, 'gbk')).toBe(text);
    expect(encoded.includes(Buffer.from('更新', 'utf8'))).toBe(false);
  });
});

describe('更新.bat 实际覆盖行为', () => {
  itWin('把 dist 与 dist-server 覆盖到上一层应用目录', async () => {
    const app = await makeTemp('memory-update-app-');
    await put(app, '启动.bat', '@echo off');
    await put(app, 'dist/old.txt', 'old');
    await put(app, 'dist-server/server/index.js', 'old server');

    const updateDir = path.join(app, '更新');
    await put(updateDir, 'dist/index.html', '<html>new</html>');
    await put(updateDir, 'dist/assets/app.js', 'new js');
    await put(updateDir, 'dist-server/server/index.js', 'new server');
    await writeUpdater(updateDir);

    const result = runUpdater(updateDir);
    expect(result.status).toBe(0);
    expect(await readFile(path.join(app, 'dist', 'index.html'), 'utf8')).toContain('new');
    expect(await readFile(path.join(app, 'dist', 'assets', 'app.js'), 'utf8')).toBe('new js');
    expect(await readFile(path.join(app, 'dist-server', 'server', 'index.js'), 'utf8')).toBe('new server');
    // 覆盖而不是清空：目标目录里多出来的旧文件保留。
    expect(await readFile(path.join(app, 'dist', 'old.txt'), 'utf8')).toBe('old');
  });

  itWin('上一层没有 启动.bat 时退出并提示', async () => {
    const root = await makeTemp('memory-update-orphan-');
    const updateDir = path.join(root, '更新');
    await put(updateDir, 'dist/index.html', '<html></html>');
    await put(updateDir, 'dist-server/server/index.js', 'x');
    await writeUpdater(updateDir);

    const result = runUpdater(updateDir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('启动.bat');
  });

  itWin('缺 dist-server 时拒绝执行', async () => {
    const app = await makeTemp('memory-update-half-');
    await put(app, '启动.bat', '@echo off');
    const updateDir = path.join(app, '更新');
    await put(updateDir, 'dist/index.html', '<html></html>');
    await writeUpdater(updateDir);

    const result = runUpdater(updateDir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('dist-server');
  });
});
