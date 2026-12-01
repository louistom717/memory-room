#!/usr/bin/env node
/**
 * macOS 交付包打包脚本。
 *
 * 只在 macOS 上生成可交付的 zip；CI 由 .github/workflows/mac-release.yml 在 macos runner 上调用。
 * 用法：
 *   node scripts/package-macos.mjs --arch arm64
 *   node scripts/package-macos.mjs --arch x64 --no-build
 *
 * 参数：
 *   --arch <arm64|x64>      目标芯片，默认取当前 Node 的 process.arch
 *   --out <zip>             输出路径，默认 release/我的影像室-mac-<arch>.zip
 *   --no-build              不重新构建，直接使用现有 dist / dist-server
 *   --no-zip                只生成 release/mac-stage-<arch>/ 目录，不压缩（本地检查目录结构用）
 *   --skip-platform-check   跳过 darwin sharp / onnxruntime 二进制检查（仅本地看目录结构，不可用于交付）
 *
 * 包内结构：
 *   <prefix>/dist              前端产物（含 fonts / models / geo / cities 离线资源）
 *   <prefix>/dist-server       服务端产物
 *   <prefix>/node_modules      生产依赖（含 darwin sharp 与 onnxruntime 二进制）
 *   <prefix>/runtime/node      随包 Node 运行时，解压后无需另装 Node
 *   <prefix>/package.json      最小运行清单
 *   <prefix>/启动.command       双击启动
 *   <prefix>/使用说明.txt       给使用者的简短说明
 */
import { execFileSync } from 'node:child_process';
import { chmod, copyFile, cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const MAC_PACKAGE_PREFIX = '我的影像室-mac';
export const MAC_START_FILE = '启动.command';
export const MAC_README_FILE = '使用说明.txt';
/** 交付包顶层只允许这些内容，任何个人数据目录都进不来。 */
export const MAC_TOP_LEVEL = ['dist', 'dist-server', 'node_modules', 'runtime', 'package.json', MAC_START_FILE, MAC_README_FILE];
/** dist 里必须存在的离线资源：缺一个就说明 public 没被复制进产物。 */
export const REQUIRED_DIST_ASSETS = [
  'index.html',
  'fonts/NotoSansSC-Regular.otf',
  'fonts/NotoSerifSC-Regular.otf',
  'models/u2netp.onnx',
  'geo/china-provinces.json',
  'geo/world-110m.json',
  'cities/cities.json',
  'cities/china-provinces-list.json',
];

export function packagePrefix(arch) {
  return `${MAC_PACKAGE_PREFIX}-${arch}`;
}

/** sharp 的 darwin 平台包名；npm 只会给当前平台装对应的一份。 */
export async function sharpDarwinPackage(root, arch) {
  const variants = { arm64: 'darwin-arm64', x64: 'darwin-x64' };
  const variant = variants[arch];
  if (!variant) throw new Error(`不支持的 macOS 架构：${arch}（只支持 arm64 / x64）`);
  const sharpPkg = path.join(root, 'node_modules', 'sharp', 'package.json');
  let optional = {};
  try {
    optional = JSON.parse(await readFile(sharpPkg, 'utf8')).optionalDependencies ?? {};
  } catch {
    throw new Error(`找不到 sharp：${sharpPkg}（先在 macOS 上执行 npm ci）`);
  }
  const name = Object.keys(optional).find((key) => /^@img\/sharp-darwin-(arm64|x64)$/.test(key));
  if (!name) throw new Error(`sharp 的 package.json 里没有 ${variant} 的平台包`);
  return name;
}

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

/** 确认 node_modules 里装的是目标芯片的 darwin 原生二进制。 */
export async function assertMacPlatformModules(root, arch) {
  const missing = [];
  const sharpName = await sharpDarwinPackage(root, arch);
  const checks = [
    `node_modules/${sharpName}/package.json`,
    `node_modules/onnxruntime-node/bin/napi-v3/darwin/${arch}/onnxruntime_binding.node`,
  ];
  for (const rel of checks) {
    if (!(await exists(path.join(root, rel)))) missing.push(rel);
  }
  const dylibDir = path.join(root, 'node_modules', 'onnxruntime-node', 'bin', 'napi-v3', 'darwin', arch);
  const files = (await exists(dylibDir)) ? await readdir(dylibDir) : [];
  if (!files.some((name) => /^libonnxruntime.*\.dylib$/.test(name))) {
    missing.push(`node_modules/onnxruntime-node/bin/napi-v3/darwin/${arch}/libonnxruntime*.dylib`);
  }
  if (missing.length > 0) {
    throw new Error(
      `macOS(${arch}) 运行时依赖缺失，请确认在 ${arch} 的 macOS 上执行 npm ci：\n  - ${missing.join('\n  - ')}`,
    );
  }
  return sharpName;
}

/** 确认 dist 里带上了字体、模型、地图与城市数据。 */
export async function assertOfflineAssets(distDir) {
  const missing = [];
  for (const rel of REQUIRED_DIST_ASSETS) {
    if (!(await exists(path.join(distDir, ...rel.split('/'))))) missing.push(rel);
  }
  if (missing.length > 0) {
    throw new Error(`dist 缺少离线资源，请确认构建前 public/ 完整：\n  - ${missing.join('\n  - ')}`);
  }
}

/** 校验打包目录的顶层结构，防止个人数据或构建垃圾混入。 */
export async function assertStageLayout(stageDir) {
  const names = (await readdir(stageDir)).sort();
  const expected = [...MAC_TOP_LEVEL].sort();
  if (names.join('\n') !== expected.join('\n')) {
    throw new Error(`打包目录顶层不符合预期：\n实际：${names.join(', ')}\n预期：${expected.join(', ')}`);
  }
  for (const dir of ['dist', 'dist-server', 'node_modules']) {
    if (!(await exists(path.join(stageDir, dir)))) {
      throw new Error(`打包目录缺少 ${dir}`);
    }
  }
  if (!(await exists(path.join(stageDir, 'dist', 'index.html')))) {
    throw new Error('打包目录缺少 dist/index.html');
  }
  if (!(await exists(path.join(stageDir, 'dist-server', 'server', 'index.js')))) {
    throw new Error('打包目录缺少 dist-server/server/index.js');
  }
  if (!(await exists(path.join(stageDir, 'runtime', 'node')))) {
    throw new Error('打包目录缺少 runtime/node');
  }
}

function runBuild() {
  console.log('构建前端（vite build）...');
  execFileSync(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  console.log('构建服务端（tsc -p tsconfig.server.json）...');
  execFileSync(process.execPath, [path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.server.json'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

/**
 * 组装打包目录。
 * nodeBin 取当前 Node 可执行文件，保证与 node_modules 原生模块同一架构。
 */
export async function prepareMacStage({
  root = ROOT,
  stageParent,
  arch,
  nodeBin = process.execPath,
  skipPlatformCheck = false,
}) {
  const distDir = path.join(root, 'dist');
  const distServerDir = path.join(root, 'dist-server');
  if (!(await exists(path.join(distDir, 'index.html')))) {
    throw new Error('缺少 dist/index.html（先运行 npm run build）');
  }
  if (!(await exists(path.join(distServerDir, 'server', 'index.js')))) {
    throw new Error('缺少 dist-server/server/index.js（先运行 npm run build:server）');
  }
  if (!(await exists(path.join(root, 'node_modules')))) {
    throw new Error('缺少 node_modules（先执行 npm ci）');
  }
  if (!skipPlatformCheck) {
    await assertMacPlatformModules(root, arch);
    if (process.arch !== arch) {
      throw new Error(
        `当前 Node 是 ${process.arch}，与目标 ${arch} 不一致；请在 ${arch} 的 macOS 上构建，或只用 --no-zip 检查目录结构`,
      );
    }
  }
  await assertOfflineAssets(distDir);

  const prefix = packagePrefix(arch);
  const stageDir = path.join(stageParent, prefix);
  await rm(stageDir, { recursive: true, force: true });
  await mkdir(stageDir, { recursive: true });

  const filter = (source) => !/\.DS_Store$|\.log$/i.test(source);
  await cp(distDir, path.join(stageDir, 'dist'), { recursive: true, filter });
  await cp(distServerDir, path.join(stageDir, 'dist-server'), { recursive: true, filter });
  await cp(path.join(root, 'node_modules'), path.join(stageDir, 'node_modules'), {
    recursive: true,
    filter,
    dereference: false,
  });

  await mkdir(path.join(stageDir, 'runtime'), { recursive: true });
  await copyFile(nodeBin, path.join(stageDir, 'runtime', 'node'));
  await chmod(path.join(stageDir, 'runtime', 'node'), 0o755);

  const appPackage = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  await writeFile(
    path.join(stageDir, 'package.json'),
    `${JSON.stringify(
      {
        name: appPackage.name,
        version: appPackage.version,
        private: true,
        type: 'module',
        description: '我的影像室 macOS 本地离线版',
        main: 'dist-server/server/index.js',
      },
      null,
      2,
    )}\n`,
  );

  const macDir = path.join(root, 'scripts', 'macos');
  for (const file of [MAC_START_FILE, MAC_README_FILE]) {
    await copyFile(path.join(macDir, file), path.join(stageDir, file));
  }
  await chmod(path.join(stageDir, MAC_START_FILE), 0o755);

  await assertStageLayout(stageDir);
  return { stageDir, prefix };
}

/** 用 ditto 压缩，保留 .command / runtime/node 的可执行位与中文文件名。 */
export async function createMacZip(stageParent, prefix, outPath) {
  if (process.platform !== 'darwin') {
    throw new Error('zip 只能在 macOS 上用 ditto 生成（保留可执行权限）；本地可用 --no-zip 检查目录');
  }
  await mkdir(path.dirname(outPath), { recursive: true });
  execFileSync(
    'ditto',
    ['-c', '-k', '--sequesterRsrc', '--keepParent', path.join(stageParent, prefix), outPath],
    { stdio: 'inherit' },
  );
  return outPath;
}

function parseArgs(argv) {
  const options = {
    arch: process.arch,
    out: undefined,
    build: true,
    zip: true,
    skipPlatformCheck: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--arch') options.arch = argv[++i];
    else if (arg === '--out') options.out = argv[++i];
    else if (arg === '--no-build') options.build = false;
    else if (arg === '--no-zip') options.zip = false;
    else if (arg === '--skip-platform-check') options.skipPlatformCheck = true;
    else throw new Error(`无法识别的参数：${arg}`);
  }
  if (options.arch !== 'arm64' && options.arch !== 'x64') {
    throw new Error(`--arch 只支持 arm64 / x64，收到：${options.arch}`);
  }
  options.out = path.resolve(
    ROOT,
    options.out ?? path.join('release', `${packagePrefix(options.arch)}.zip`),
  );
  return options;
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.build) runBuild();

  const stageParent = path.join(ROOT, 'release', `mac-stage-${options.arch}`);
  console.log(`组装 macOS(${options.arch}) 交付目录...`);
  const { stageDir, prefix } = await prepareMacStage({
    stageParent,
    arch: options.arch,
    skipPlatformCheck: options.skipPlatformCheck,
  });
  console.log(`打包目录：${stageDir}`);

  if (options.zip) {
    const out = await createMacZip(stageParent, prefix, options.out);
    console.log(`已生成 macOS 交付包：${out}`);
  } else {
    console.log('已跳过压缩（--no-zip）');
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
