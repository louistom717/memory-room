import { describe, expect, it } from 'vitest';
import type { ImportJobView } from '../../src/shared/types.ts';
import {
  FOOTPRINT_IMPORT_LIMITS,
  FOOTPRINT_IMPORT_NO_GPS_REASON,
  buildImportFootprintPrompt,
} from '../../src/shared/importFootprint.ts';

function job(patch: Partial<ImportJobView>): ImportJobView {
  return {
    id: 'job-1',
    kind: 'import',
    status: 'done',
    total: 3,
    done: 3,
    imported: 3,
    duplicates: 0,
    failures: [],
    ...patch,
  };
}

const citySuggestion = {
  cityCode: 'CN-HANGZHOU',
  cityName: '杭州',
  province: '浙江省',
  countryName: '中国',
  lng: 120.1551,
  lat: 30.2741,
  match: 'radius' as const,
  photoIds: ['p1', 'p2'],
  photoCount: 2,
  visits: ['2024-05-01'],
};

describe('导入后点亮足迹的弹窗内容', () => {
  it('什么都没导入（全是重复/失败）时不弹窗', () => {
    expect(buildImportFootprintPrompt(job({ imported: 0 }))).toBeNull();
    expect(buildImportFootprintPrompt(job({ status: 'running' }))).toBeNull();
    expect(buildImportFootprintPrompt(null)).toBeNull();
  });

  it('识别到城市时列出城市与张数，并写明判断局限', () => {
    const prompt = buildImportFootprintPrompt(
      job({ locatedPhotos: 2, unlocatedPhotos: 1, locationSuggestions: [citySuggestion] }),
    );

    expect(prompt?.kind).toBe('cities');
    expect(prompt?.cities).toHaveLength(1);
    expect(prompt?.cities[0].cityName).toBe('杭州');
    expect(prompt?.cities[0].photoCount).toBe(2);
    expect(prompt?.title).toContain('1 座城市');
    expect(prompt?.notes).toContain(FOOTPRINT_IMPORT_LIMITS[0]);
    expect(prompt?.notes).toContain(FOOTPRINT_IMPORT_LIMITS[1]);
    expect(prompt?.notes.some((note) => note.includes('另有 1 张照片没有位置信息'))).toBe(true);
  });

  it('整批都没有位置信息时同样弹窗，并说明原因', () => {
    const prompt = buildImportFootprintPrompt(
      job({ locatedPhotos: 0, unlocatedPhotos: 3, unmatchedPhotos: 0, locationSuggestions: [] }),
    );

    expect(prompt?.kind).toBe('empty');
    expect(prompt?.cities).toEqual([]);
    expect(prompt?.title).toContain('没有可以点亮');
    expect(prompt?.notes.join('\n')).toContain('3 张照片没有位置信息');
    expect(prompt?.notes.join('\n')).toContain(FOOTPRINT_IMPORT_NO_GPS_REASON);
    expect(prompt?.notes).toContain(FOOTPRINT_IMPORT_LIMITS[0]);
  });

  it('有坐标但不在城市库里时说明是覆盖范围问题', () => {
    const prompt = buildImportFootprintPrompt(
      job({ locatedPhotos: 0, unlocatedPhotos: 0, unmatchedPhotos: 2, locationSuggestions: [] }),
    );

    expect(prompt?.kind).toBe('empty');
    expect(prompt?.notes.join('\n')).toContain('2 张照片有坐标');
    expect(prompt?.notes.join('\n')).toContain('不在城市库覆盖范围内');
  });

  it('没有定位也没有坐标却能导入时，仍给出兜底说明而不是空弹窗', () => {
    const prompt = buildImportFootprintPrompt(
      job({ locatedPhotos: 0, unlocatedPhotos: 0, unmatchedPhotos: 0, locationSuggestions: [] }),
    );

    expect(prompt?.kind).toBe('empty');
    expect(prompt?.notes.length).toBeGreaterThan(0);
  });
});
