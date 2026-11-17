import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cityByCode, isCityRecord, searchCities, type CityRecord } from '../../src/shared/cities.ts';

const citiesPath = path.resolve(process.cwd(), 'public/cities/cities.json');

async function loadCities(): Promise<CityRecord[]> {
  const raw = JSON.parse(await readFile(citiesPath, 'utf8')) as unknown;
  expect(Array.isArray(raw)).toBe(true);
  return (raw as unknown[]).filter(isCityRecord);
}

describe('离线城市库', () => {
  it('覆盖国内与境外城市，编码唯一、坐标合法、中文名齐全', async () => {
    const cities = await loadCities();
    expect(cities.length).toBeGreaterThanOrEqual(250);
    expect(cities.filter((city) => city.country === '中国').length).toBeGreaterThanOrEqual(150);
    expect(cities.filter((city) => city.country !== '中国').length).toBeGreaterThanOrEqual(100);

    const codes = cities.map((city) => city.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const city of cities) {
      expect(city.code).toMatch(/^[A-Z]{2}-[A-Z0-9_]+$/);
      expect(city.nameZh.length).toBeGreaterThan(0);
      expect(city.lng).toBeGreaterThanOrEqual(-180);
      expect(city.lng).toBeLessThanOrEqual(180);
      expect(city.lat).toBeGreaterThanOrEqual(-90);
      expect(city.lat).toBeLessThanOrEqual(90);
    }
    for (const city of cities.filter((item) => item.country === '中国')) {
      expect(city.province, `${city.nameZh} 缺少省份`).toBeTruthy();
    }

    const names = new Set(cities.map((city) => city.nameZh));
    for (const required of ['北京', '上海', '广州', '成都', '西安', '拉萨', '三亚', '香港', '东京', '巴黎', '纽约', '悉尼']) {
      expect(names.has(required), `缺少 ${required}`).toBe(true);
    }

    expect(cityByCode(cities, 'CN-QINGDAO')?.nameZh).toBe('青岛');
    expect(cityByCode(cities, 'NOPE')).toBeUndefined();
  });

  it('搜索支持中文、拼音与省份；空查询不返回结果', async () => {
    const cities = await loadCities();

    expect(searchCities(cities, '北京')[0]?.nameZh).toBe('北京');
    expect(searchCities(cities, 'sanya')[0]?.nameZh).toBe('三亚');
    expect(searchCities(cities, 'Qing')[0]?.nameZh).toBe('青岛');
    expect(searchCities(cities, '云南').every((city) => city.province === '云南省')).toBe(true);
    expect(searchCities(cities, '日本').every((city) => city.country === '日本')).toBe(true);
    expect(searchCities(cities, '北京', 1)).toHaveLength(1);
    expect(searchCities(cities, '   ')).toEqual([]);
    expect(searchCities(cities, '不存在的地方')).toEqual([]);
  });
});
