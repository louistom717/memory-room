import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const drawer = readFileSync(
  new URL('../../src/client/components/PhotoDrawer.tsx', import.meta.url),
  'utf8',
);
const dialog = readFileSync(
  new URL('../../src/client/components/FootprintImportDialog.tsx', import.meta.url),
  'utf8',
);

describe('导入照片后的点亮足迹弹窗', () => {
  it('导入完成后只渲染一次弹窗，并带上这次任务的结果', () => {
    expect(drawer).toMatch(/setSuggestJob\(result\)/);
    expect(drawer.match(/<FootprintImportDialog /g)).toHaveLength(1);
    expect(drawer).toMatch(/suggestJob && <FootprintImportDialog job=\{suggestJob\}/);
  });

  it('弹窗用共享的提示模型，城市可勾选、默认全选，未勾选不能确认', () => {
    expect(dialog).toMatch(/buildImportFootprintPrompt\(job\)/);
    expect(dialog).toMatch(/type="checkbox"/);
    expect(dialog).toMatch(/prompt\?\.cities \?\? \[\]\)\.map\(\(city\) => city\.cityCode\)/);
    expect(dialog).toMatch(/disabled=\{busy \|\| checked\.length === 0\}/);
  });

  it('确认时只提交勾选城市的编码与照片 id，成功后刷新足迹', () => {
    expect(dialog).toMatch(/api\.applyImportLocations\(/);
    expect(dialog).toMatch(/cityCode: city\.cityCode, photoIds: city\.photoIds/);
    expect(dialog).toMatch(/invalidateQueries\(\{ queryKey: \['locations'\] \}\)/);
  });

  it('取消不写数据：关闭按钮只调用 onClose，不发起请求', () => {
    const cancelBlock = dialog.slice(dialog.indexOf('btn ghost small'), dialog.indexOf('btn ghost small') + 260);
    expect(cancelBlock).toContain('onClick={onClose}');
    expect(cancelBlock).not.toContain('applyImportLocations');
  });

  it('弹窗展示判断依据与局限，说明文字来自共享常量', () => {
    expect(dialog).toMatch(/按拍摄点落在行政边界内/);
    expect(dialog).toMatch(/按拍摄点距城市中心 50 公里内/);
    expect(dialog).toMatch(/prompt\.notes\.map/);
  });
});
