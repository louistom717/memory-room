import type { ImportCitySuggestion, ImportJobView } from './types.ts';

/** 为什么没有位置：导入弹窗里必须说明，不能静默跳过。 */
export const FOOTPRINT_IMPORT_NO_GPS_REASON =
  '可能是社交软件导出时抹掉了坐标、本身是截图，或者拍摄时没有开启定位。';

/** 识别依据的局限说明：弹窗里必须展示，避免用户误以为结果是精确的行政区划。 */
export const FOOTPRINT_IMPORT_LIMITS = [
  '城市库覆盖有限：只收录了 300 多个城市，不在库里的地点识别不出来。',
  '靠半径匹配的城市（距城市中心 50 公里内）在靠近边界时可能落到隔壁城市。',
];

export interface ImportFootprintPrompt {
  kind: 'cities' | 'empty';
  title: string;
  intro: string;
  cities: ImportCitySuggestion[];
  notes: string[];
}

/**
 * 一批导入结束后只生成一次弹窗内容；没有可写入的城市也要给出原因，不能静默跳过。
 * 返回 null 表示这批什么都没导入（全是重复或失败），不需要打扰用户。
 */
export function buildImportFootprintPrompt(
  job: ImportJobView | null | undefined,
): ImportFootprintPrompt | null {
  if (!job || job.status !== 'done' || job.imported <= 0) return null;

  const cities = (job.locationSuggestions ?? []).filter((city) => city.photoIds.length > 0);
  const unlocated = job.unlocatedPhotos ?? 0;
  const unmatched = job.unmatchedPhotos ?? 0;
  const located = job.locatedPhotos ?? 0;

  if (cities.length === 0) {
    const reasons: string[] = [];
    if (unlocated > 0) {
      reasons.push(`${unlocated} 张照片没有位置信息：${FOOTPRINT_IMPORT_NO_GPS_REASON}`);
    }
    if (unmatched > 0) {
      reasons.push(`${unmatched} 张照片有坐标，但不在城市库覆盖范围内，无法判断属于哪座城市。`);
    }
    if (reasons.length === 0) {
      reasons.push('这批照片没有可用的拍摄位置信息，无法判断城市。');
    }
    return {
      kind: 'empty',
      title: '这次没有可以点亮的城市',
      intro: '没有识别到足迹城市，所以没有改动任何足迹数据。',
      cities: [],
      notes: [...reasons, ...FOOTPRINT_IMPORT_LIMITS],
    };
  }

  const photoCount = cities.reduce((sum, city) => sum + city.photoCount, 0);
  const notes: string[] = [];
  if (unlocated > 0) notes.push(`另有 ${unlocated} 张照片没有位置信息，无法识别城市。`);
  if (unmatched > 0) notes.push(`另有 ${unmatched} 张照片的位置不在城市库里，没有计入。`);
  notes.push(...FOOTPRINT_IMPORT_LIMITS);

  return {
    kind: 'cities',
    title: `在足迹里点亮这 ${cities.length} 座城市？`,
    intro: `识别到 ${cities.length} 座城市、共 ${photoCount} 张照片（有定位的 ${located} 张）。勾选后确认才会写入足迹。`,
    cities,
    notes,
  };
}
