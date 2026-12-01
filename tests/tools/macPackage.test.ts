import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  MAC_README_FILE,
  MAC_START_FILE,
  MAC_TOP_LEVEL,
  REQUIRED_DIST_ASSETS,
  assertMacPlatformModules,
  assertOfflineAssets,
  packagePrefix,
  prepareMacStage,
  sharpDarwinPackage,
} from '../../scripts/package-macos.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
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

/** 造一份与真包同构的最小目录，用来验证组装/校验逻辑。 */
async function makeFakeRoot(arch: string): Promise<string> {
  const root = await makeTemp(`macpkg-${arch}-`);
  await put(root, 'package.json', JSON.stringify({ name: 'memory-room', version: '9.9.9' }));
  for (const rel of REQUIRED_DIST_ASSETS) await put(root, `dist/${rel}`);
  await put(root, 'dist/assets/app.js');
  await put(root, 'dist-server/server/index.js');
  await put(root, 'node_modules/sharp/package.json', JSON.stringify({
    optionalDependencies: {
      [`@img/sharp-darwin-${arch}`]: '^0.35.5',
      '@img/sharp-win32-x64': '^0.35.5',
    },
  }));
  await put(root, `node_modules/@img/sharp-darwin-${arch}/package.json`, '{}');
  await put(root, `node_modules/onnxruntime-node/bin/napi-v3/darwin/${arch}/onnxruntime_binding.node`);
  await put(root, `node_modules/onnxruntime-node/bin/napi-v3/darwin/${arch}/libonnxruntime.1.20.1.dylib`);
  await put(root, 'node_modules/some-runtime-dep/index.js');
  await put(root, 'scripts/macos/启动.command', '#!/bin/bash\necho launcher\n');
  await put(root, 'scripts/macos/使用说明.txt', '说明\n');
  await put(root, 'fake-node', 'node-binary');
  return root;
}

afterAll(async () => {
  await Promise.all(temps.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('macOS 打包：平台与离线资源校验', () => {
  it('按芯片找到 sharp 的 darwin 平台包', async () => {
    const root = await makeFakeRoot('arm64');
    expect(await sharpDarwinPackage(root, 'arm64')).toBe('@img/sharp-darwin-arm64');
  });

  it('缺少 darwin 原生二进制时明确报错，而不是产出坏包', async () => {
    const root = await makeFakeRoot('arm64');
    await rm(path.join(root, 'node_modules', 'onnxruntime-node'), { recursive: true, force: true });
    await expect(assertMacPlatformModules(root, 'arm64')).rejects.toThrow(/运行时依赖缺失/);
    await expect(assertMacPlatformModules(root, 'arm64')).rejects.toThrow(/onnxruntime_binding\.node/);
  });

  it('dist 缺字体/模型/地图/城市时拒绝打包', async () => {
    const root = await makeFakeRoot('arm64');
    await rm(path.join(root, 'dist', 'models', 'u2netp.onnx'));
    await expect(assertOfflineAssets(path.join(root, 'dist'))).rejects.toThrow(/models\/u2netp\.onnx/);
  });
});

describe('macOS 打包：目录内容', () => {
  it('组装出的包只含运行所需内容，且 node 随包附带', async () => {
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    const root = await makeFakeRoot(arch);
    const stageParent = path.join(root, 'release', 'stage');
    const { stageDir, prefix } = await prepareMacStage({
      root,
      stageParent,
      arch,
      nodeBin: path.join(root, 'fake-node'),
    });

    expect(prefix).toBe(packagePrefix(arch));
    expect(stageDir).toBe(path.join(stageParent, prefix));
    expect((await readdir(stageDir)).sort()).toEqual([...MAC_TOP_LEVEL].sort());

    const appPackage = JSON.parse(await readFile(path.join(stageDir, 'package.json'), 'utf8'));
    expect(appPackage).toMatchObject({
      name: 'memory-room',
      version: '9.9.9',
      type: 'module',
      main: 'dist-server/server/index.js',
    });
    expect(appPackage.dependencies).toBeUndefined();
    expect(appPackage.devDependencies).toBeUndefined();

    expect(await readFile(path.join(stageDir, 'runtime', 'node'), 'utf8')).toBe('node-binary');
    expect(await readFile(path.join(stageDir, MAC_START_FILE), 'utf8')).toContain('echo launcher');
    expect(await readFile(path.join(stageDir, MAC_README_FILE), 'utf8')).toContain('说明');
    // 运行时依赖被完整带进包，个人数据目录一个都不存在
    expect(await readFile(path.join(stageDir, 'node_modules', 'some-runtime-dep', 'index.js'), 'utf8')).toBe('x');
    for (const banned of ['data', 'photos', 'originals', 'thumbs', '.trash']) {
      await expect(readdir(path.join(stageDir, banned))).rejects.toThrow();
    }
  });
});

describe('macOS 交付：启动文件与说明', () => {
  it('启动.command 用包内 Node 起服务，并提示 Gatekeeper 处理方式', async () => {
    const launcher = await readFile(path.join(ROOT, 'scripts', 'macos', MAC_START_FILE), 'utf8');
    expect(launcher.startsWith('#!/bin/bash')).toBe(true);
    expect(launcher).not.toContain('\r');
    expect(launcher).toContain('cd "$(dirname "$0")"');
    expect(launcher).toContain('"runtime/node" "dist-server/server/index.js"');
    expect(launcher).toContain('chmod +x "runtime/node"');
    expect(launcher).toContain('xattr -dr com.apple.quarantine');
    expect(launcher).toContain('read -n 1 -s -r');
    expect(launcher).toContain('dist/index.html');
  });

  it('.gitattributes 保证 shell 脚本保持 LF，避免 CRLF 破坏 shebang', async () => {
    const attrs = await readFile(path.join(ROOT, '.gitattributes'), 'utf8');
    expect(attrs).toContain('*.command text eol=lf');
    expect(attrs).toContain('*.bat text eol=crlf');
  });

  it('包内使用说明覆盖双击、Gatekeeper、端口与数据备份', async () => {
    const readme = await readFile(path.join(ROOT, 'scripts', 'macos', MAC_README_FILE), 'utf8');
    expect(readme).toContain('双击');
    expect(readme).toContain('xattr -dr com.apple.quarantine');
    expect(readme).toContain('127.0.0.1:5178');
    expect(readme).toContain('data/');
    expect(readme).toContain('右键');
  });

  it('仓库里的中文操作文档覆盖完整流程', async () => {
    const doc = await readFile(path.join(ROOT, 'docs', 'mac-release.md'), 'utf8');
    for (const keyword of ['Private', 'git push', 'Run workflow', 'Artifacts', '启动.command', 'xattr', 'data/', 'server.log']) {
      expect(doc).toContain(keyword);
    }
  });

  it('GitHub 逐步操作清单覆盖分支差异、额度与 Gatekeeper', async () => {
    const doc = await readFile(path.join(ROOT, 'docs', 'github-mac-build-checklist.md'), 'utf8');
    for (const keyword of [
      'Private',
      'git push -u origin main',
      'master',
      'Run workflow',
      'include_intel',
      '2,000',
      'Artifacts',
      'xattr -dr com.apple.quarantine',
      'chmod +x',
      'data/',
    ]) {
      expect(doc).toContain(keyword);
    }
  });
});

describe('macOS CI：工作流结构', () => {
  const raw = readFileSync(path.join(ROOT, '.github', 'workflows', 'mac-release.yml'), 'utf8');
  const workflow = parse(raw) as {
    on: Record<string, { inputs?: Record<string, { type?: string }> }>;
    jobs: Record<string, {
      'runs-on'?: string;
      'continue-on-error'?: boolean;
      if?: string;
      steps: Array<{ uses?: string; run?: string; with?: Record<string, unknown> }>;
    }>;
  };

  it('YAML 可解析且不含 Tab 缩进', () => {
    expect(raw).not.toMatch(/\t/);
    expect(workflow.on.workflow_dispatch.inputs?.include_intel?.type).toBe('boolean');
  });

  it('arm64 任务在 macOS runner 上构建、测试并上传交付包', () => {
    const job = workflow.jobs['macos-arm64'];
    expect(job['runs-on']).toBe('macos-14');
    const runs = job.steps.map((step) => step.run ?? '').join('\n');
    expect(runs).toContain('npm ci');
    expect(runs).toContain('npm run typecheck');
    expect(runs).toContain('npm test');
    expect(runs).toContain('npm run build && npm run build:server');
    expect(runs).toContain('npm prune --omit=dev');
    expect(runs).toContain('node scripts/package-macos.mjs --arch arm64 --no-build');
    // 冒烟测试：解压后启动服务并请求首页与接口
    expect(runs).toContain('ditto -x -k');
    expect(runs).toContain('http://127.0.0.1:5199/');
    expect(runs).toContain('/api/photos');
    const upload = job.steps.find((step) => step.uses === 'actions/upload-artifact@v4');
    expect(upload?.with?.path).toBe('release/我的影像室-mac-arm64.zip');
    expect(upload?.with?.name).toBe('memory-room-mac-arm64');
  });

  it('Intel x64 任务默认不跑，且失败不影响 arm64 产物', () => {
    const job = workflow.jobs['macos-x64'];
    expect(job['runs-on']).toBe('macos-15-intel');
    expect(job['continue-on-error']).toBe(true);
    expect(job.if).toContain('inputs.include_intel');
    expect(job.steps.map((step) => step.run ?? '').join('\n')).toContain(
      'node scripts/package-macos.mjs --arch x64 --no-build',
    );
  });
});

describe('推仓库前：忽略规则', () => {
  it('个人数据、依赖、旧交付目录与 zip 都不入库', async () => {
    const ignore = await readFile(path.join(ROOT, '.gitignore'), 'utf8');
    for (const pattern of ['data/', 'data-*/', 'node_modules/', 'Version2*/', '/*.zip', 'release/']) {
      expect(ignore).toContain(pattern);
    }
  });
});
