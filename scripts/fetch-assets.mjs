import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const fontsDir = path.join(root, 'public', 'fonts');
const geoDir = path.join(root, 'public', 'geo');
const citiesDir = path.join(root, 'public', 'cities');

async function fetchBuffer(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

async function tryDownload(url, dest) {
  try {
    const buf = await fetchBuffer(url);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, buf);
    console.log(`OK   ${url} -> ${dest} (${(buf.length / 1024).toFixed(1)} KB)`);
    return true;
  } catch (err) {
    console.warn(`FAIL ${url}: ${err.message}`);
    return false;
  }
}

async function main() {
  await mkdir(fontsDir, { recursive: true });
  await mkdir(geoDir, { recursive: true });
  await mkdir(citiesDir, { recursive: true });

  const fontSources = [
    {
      dest: path.join(fontsDir, 'NotoSerifSC-Regular.otf'),
      urls: [
        'https://raw.githubusercontent.com/googlefonts/noto-cjk/main/Serif/SubsetOTF/SC/NotoSerifSC-Regular.otf',
        'https://cdn.jsdelivr.net/gh/googlefonts/noto-cjk@main/Serif/SubsetOTF/SC/NotoSerifSC-Regular.otf',
      ],
    },
    {
      dest: path.join(fontsDir, 'NotoSansSC-Regular.otf'),
      urls: [
        'https://raw.githubusercontent.com/googlefonts/noto-cjk/main/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf',
        'https://cdn.jsdelivr.net/gh/googlefonts/noto-cjk@main/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf',
      ],
    },
  ];

  for (const f of fontSources) {
    let ok = false;
    for (const url of f.urls) {
      ok = await tryDownload(url, f.dest);
      if (ok) break;
    }
    if (!ok) console.warn(`字体缺失：${f.dest}`);
  }

  const worldOk = await tryDownload(
    'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json',
    path.join(geoDir, 'world-110m.json'),
  );
  if (!worldOk) {
    await tryDownload(
      'https://unpkg.com/world-atlas@2/countries-110m.json',
      path.join(geoDir, 'world-110m.json'),
    );
  }

  await tryDownload(
    'https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json',
    path.join(geoDir, 'china-provinces.json'),
  );

  await tryDownload(
    'https://geo.datav.aliyun.com/areas_v3/bound/100000.json',
    path.join(citiesDir, 'china-provinces-list.json'),
  );

  const citiesPath = path.join(citiesDir, 'cities.json');
  try {
    const existing = JSON.parse(await readFile(citiesPath, 'utf8'));
    console.log(`城市库已存在：${existing.length} 条`);
  } catch {
    await writeFile(citiesPath, JSON.stringify([], null, 2), 'utf8');
    console.log('城市库初始化为空，等待 build-cities 脚本填充');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
