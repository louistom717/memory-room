/**
 * 断网审计：确认运行期资源全部来自本地。
 *
 *   npm run build && npm run audit:offline
 *
 * 检查项：
 *  1. dist/index.html 的 script / link / img 全部是本地路径；
 *  2. dist 内的 CSS 没有远程 url() / @import；
 *  3. dist 内的 JS 没有 remote fetch / import / WebSocket；
 *  4. 字体、地图、城市库在 public 与 dist 中都存在且非空；
 *  5. 前端源码（src/client、src/shared）不出现外部 http(s) 地址。
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const failures = [];
const passed = [];

function fail(message) {
  failures.push(message);
}

function ok(message) {
  passed.push(message);
}

async function listFiles(dir, ext) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full, ext)));
    else if (!ext || entry.name.endsWith(ext)) out.push(full);
  }
  return out;
}

async function main() {
  const indexFile = path.join(root, 'dist', 'index.html');
  try {
    await stat(indexFile);
  } catch {
    fail('缺少 dist/index.html，请先运行 npm run build');
    report();
    return;
  }

  // 1. index.html 资源引用
  const html = await readFile(indexFile, 'utf8');
  const htmlRefs = [...html.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  for (const ref of htmlRefs) {
    if (/^(https?:)?\/\//i.test(ref) && !/^\/\//.test(ref)) {
      fail(`dist/index.html 引用了外部资源：${ref}`);
    }
    if (ref.startsWith('//')) fail(`dist/index.html 使用了协议相对地址：${ref}`);
  }
  const remoteTags = /<(script|link|img|iframe)[^>]+(src|href)\s*=\s*["']https?:/gi;
  if (remoteTags.test(html)) fail('dist/index.html 含外部 script/link/img/iframe');
  if (!failures.length) ok(`dist/index.html：${htmlRefs.length} 个引用全部本地`);

  // 2. CSS
  const cssFiles = await listFiles(path.join(root, 'dist'), '.css');
  if (cssFiles.length === 0) fail('dist 内没有 CSS 文件，构建可能不完整');
  for (const file of cssFiles) {
    const css = await readFile(file, 'utf8');
    const rel = path.relative(root, file);
    for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
      const url = m[1];
      if (/^(https?:)?\/\//i.test(url)) fail(`${rel} 使用了远程 url()：${url}`);
    }
    if (/@import\s+(url\()?["']?https?:/i.test(css)) fail(`${rel} 使用了远程 @import`);
    for (const m of css.matchAll(/url\(\s*["']?(\/fonts\/[^"')]+)["']?\s*\)/gi)) {
      const asset = path.join(root, 'dist', ...m[1].split('/').filter(Boolean));
      try {
        const info = await stat(asset);
        if (info.size <= 0) fail(`字体文件为空：${m[1]}`);
      } catch {
        fail(`CSS 引用的字体缺失：${m[1]}`);
      }
    }
  }
  ok(`CSS ${cssFiles.length} 个文件：无远程 url() / @import，字体均在 dist 内`);

  // 3. JS
  const jsFiles = await listFiles(path.join(root, 'dist'), '.js');
  if (jsFiles.length === 0) fail('dist 内没有 JS 文件，构建可能不完整');
  const remoteCall = /(?:fetch|import)\s*\(\s*["'`]https?:\/\/|new\s+WebSocket\s*\(\s*["'`]wss?:\/\//;
  for (const file of jsFiles) {
    const js = await readFile(file, 'utf8');
    const rel = path.relative(root, file);
    if (remoteCall.test(js)) fail(`${rel} 含远程 fetch/import/WebSocket`);
    if (/["'`]https?:\/\/(?!www\.w3\.org)[^"'`\s]+["'`]/.test(js)) {
      // 说明文档类字符串（如 react.dev 报错链接）不会发起请求，仅提示。
      const sample = js.match(/["'`]https?:\/\/[^"'`\s]+["'`]/)?.[0] ?? '';
      console.log(`  提示：${rel} 含 URL 字符串 ${sample}（若仅用于报错文案可忽略）`);
    }
  }
  ok(`JS ${jsFiles.length} 个文件：无远程 fetch/import/WebSocket`);

  // 4. 本地静态资源
  const required = [
    'fonts/NotoSerifSC-Regular.otf',
    'fonts/NotoSansSC-Regular.otf',
    'fonts/ofl/Inter.ttf',
    'fonts/ofl/Jost.ttf',
    'fonts/ofl/EBGaramond.ttf',
    'fonts/ofl/LibreCaslonText.ttf',
    'fonts/ofl/Archivo.ttf',
    'fonts/ofl/SourceSans3.ttf',
    'fonts/ofl/LibreBodoni.ttf',
    'fonts/ofl/Roboto.ttf',
    'fonts/ofl/NunitoSans.ttf',
    'fonts/ofl/ArchivoBlack-Regular.ttf',
    'fonts/ofl/Poppins-Regular.ttf',
    'fonts/ofl/BarlowCondensed-Regular.ttf',
    'fonts/ofl/Righteous-Regular.ttf',
    'fonts/ofl/LibreBaskerville-Italic.ttf',
    'fonts/ofl/PermanentMarker-Regular.ttf',
    'fonts/ofl/SpecialElite-Regular.ttf',
    'fonts/ofl/PlayfairDisplay.ttf',
    'fonts/ofl/PoiretOne-Regular.ttf',
    'fonts/ofl/RockSalt-Regular.ttf',
    'fonts/ofl/LICENSE-Inter.txt',
    'fonts/ofl/LICENSE-Jost.txt',
    'fonts/ofl/LICENSE-EBGaramond.txt',
    'fonts/ofl/LICENSE-LibreCaslonText.txt',
    'fonts/ofl/LICENSE-Archivo.txt',
    'fonts/ofl/LICENSE-SourceSans3.txt',
    'fonts/ofl/LICENSE-LibreBodoni.txt',
    'fonts/ofl/LICENSE-Roboto.txt',
    'fonts/ofl/LICENSE-NunitoSans.txt',
    'fonts/ofl/LICENSE-ArchivoBlack.txt',
    'fonts/ofl/LICENSE-Poppins.txt',
    'fonts/ofl/LICENSE-BarlowCondensed.txt',
    'fonts/ofl/LICENSE-Righteous.txt',
    'fonts/ofl/LICENSE-LibreBaskerville.txt',
    'fonts/ofl/LICENSE-PermanentMarker.txt',
    'fonts/ofl/LICENSE-SpecialElite.txt',
    'fonts/ofl/LICENSE-PlayfairDisplay.txt',
    'fonts/ofl/LICENSE-PoiretOne.txt',
    'fonts/ofl/LICENSE-RockSalt.txt',
    'fonts/SOURCES.json',
    'geo/world-110m.json',
    'geo/china-provinces.json',
    'geo/china-prefectures.json',
    'geo/china-cities.json',
    'cities/cities.json',
    'models/u2netp.onnx',
  ];
  for (const rel of required) {
    for (const base of ['public', 'dist']) {
      const file = path.join(root, base, ...rel.split('/'));
      try {
        const info = await stat(file);
        if (info.size < 1000) fail(`${base}/${rel} 体积异常（${info.size} B）`);
      } catch {
        fail(`缺少 ${base}/${rel}`);
      }
    }
  }
  const citiesRaw = await readFile(path.join(root, 'public', 'cities', 'cities.json'), 'utf8').catch(() => '[]');
  const cities = JSON.parse(citiesRaw);
  if (!Array.isArray(cities) || cities.length < 250) fail(`城市库数量不足：${Array.isArray(cities) ? cities.length : 0}`);
  ok(`离线资源齐全：字体 ${required.filter((rel) => rel.startsWith('fonts/')).length} 个文件、地图 ${required.filter((rel) => rel.startsWith('geo/')).length} 个、城市库 ${cities.length} 条（public 与 dist 各一份）`);

  // 5. 本地抠图模型与推理运行时（贴纸功能）
  const modelInfo = await stat(path.join(root, 'public', 'models', 'u2netp.onnx')).catch(() => null);
  if (!modelInfo) fail('缺少抠图模型 public/models/u2netp.onnx');
  else ok(`抠图模型 u2netp 本地就绪（${(modelInfo.size / 1024 / 1024).toFixed(2)} MB），运行期不下载权重`);

  const ortRoot = path.join(root, 'node_modules', 'onnxruntime-node');
  const ortEntry = await stat(path.join(ortRoot, 'package.json')).catch(() => null);
  if (!ortEntry) fail('缺少本地推理依赖 onnxruntime-node，请先 npm install');
  const binding = path.join(ortRoot, 'bin', 'napi-v3', process.platform, process.arch, 'onnxruntime_binding.node');
  const bindingInfo = await stat(binding).catch(() => null);
  if (!bindingInfo) fail(`缺少 onnxruntime-node 原生二进制：bin/napi-v3/${process.platform}/${process.arch}`);
  else ok(`ONNX Runtime 原生二进制已就位（${process.platform}/${process.arch}），推理全程离线`);

  const mattingSource = await readFile(path.join(root, 'src', 'server', 'media', 'matting.ts'), 'utf8').catch(() => '');
  if (!mattingSource) fail('缺少抠图模块 src/server/media/matting.ts');
  else if (/https?:\/\//.test(mattingSource)) fail('src/server/media/matting.ts 含外部 http(s) 地址');
  else ok('抠图模块只读本地文件，源码里没有任何外部地址');

  // 6. 前端源码无外部地址
  const sourceFiles = [
    ...(await listFiles(path.join(root, 'src', 'client'), '.ts')),
    ...(await listFiles(path.join(root, 'src', 'client'), '.tsx')),
    ...(await listFiles(path.join(root, 'src', 'client'), '.css')),
    ...(await listFiles(path.join(root, 'src', 'shared'), '.ts')),
  ];
  for (const file of sourceFiles) {
    const text = await readFile(file, 'utf8');
    const rel = path.relative(root, file);
    for (const m of text.matchAll(/https?:\/\/[^\s"'`)<>\\)]+/g)) {
      if (m[0].startsWith('https://www.w3.org/')) continue;
      fail(`${rel} 含外部地址：${m[0]}`);
    }
  }
  ok(`前端源码 ${sourceFiles.length} 个文件：无外部 http(s) 地址`);

  report();
}

function report() {
  console.log('');
  for (const line of passed) console.log(`  ✓ ${line}`);
  if (failures.length === 0) {
    console.log('\n  离线审计通过：全部运行期资源均为本地文件。\n');
    process.exit(0);
  }
  console.log('');
  for (const line of failures) console.error(`  ✗ ${line}`);
  console.error(`\n  离线审计失败：${failures.length} 项问题。\n`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
