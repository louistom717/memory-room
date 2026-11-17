export interface CityRecord {
  code: string;
  nameZh: string;
  nameEn: string;
  country: string;
  province?: string;
  lng: number;
  lat: number;
}

export function isCityRecord(value: unknown): value is CityRecord {
  if (!value || typeof value !== 'object') return false;
  const city = value as Record<string, unknown>;
  return (
    typeof city.code === 'string' &&
    city.code.length > 0 &&
    typeof city.nameZh === 'string' &&
    city.nameZh.length > 0 &&
    typeof city.nameEn === 'string' &&
    typeof city.country === 'string' &&
    Number.isFinite(city.lng) &&
    Number.isFinite(city.lat) &&
    Math.abs(Number(city.lng)) <= 180 &&
    Math.abs(Number(city.lat)) <= 90
  );
}

export function normalizeCityQuery(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '');
}

export function searchCities(cities: CityRecord[], raw: string, limit = 8): CityRecord[] {
  const query = normalizeCityQuery(raw);
  if (!query) return [];
  const scored: { city: CityRecord; score: number }[] = [];
  for (const city of cities) {
    const nameZh = city.nameZh.toLowerCase();
    const nameEn = city.nameEn.toLowerCase().replace(/\s+/g, '');
    const province = (city.province ?? '').toLowerCase();
    let score = -1;
    if (nameZh === query || nameEn === query) score = 0;
    else if (nameZh.startsWith(query) || nameEn.startsWith(query)) score = 1;
    else if (nameZh.includes(query) || nameEn.includes(query)) score = 2;
    else if (province.includes(query) || city.country.toLowerCase().includes(query)) score = 3;
    if (score >= 0) scored.push({ city, score });
  }
  scored.sort((a, b) => a.score - b.score || a.city.nameZh.localeCompare(b.city.nameZh));
  return scored.slice(0, limit).map((item) => item.city);
}

export function cityByCode(cities: CityRecord[], code: string): CityRecord | undefined {
  return cities.find((city) => city.code === code);
}
