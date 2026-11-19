import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');

function sliceBetween(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  expect(from, `找不到起点 ${start}`).toBeGreaterThanOrEqual(0);
  const to = source.indexOf(end, from + start.length);
  expect(to, `找不到终点 ${end}`).toBeGreaterThan(from);
  return source.slice(from, to);
}

describe('导出 PDF 的后台交互', () => {
  it('点击生成后立即收起配置弹窗，导出在后台进行', () => {
    const fn = sliceBetween(reader, 'const runExport = async () => {', 'const downloadExport =');
    // 先关弹窗再 await，阅读界面不被导出过程挡住
    const closeAt = fn.indexOf('setExportOpen(false)');
    const awaitAt = fn.indexOf('await api.exportAlbum');
    expect(closeAt).toBeGreaterThanOrEqual(0);
    expect(awaitAt).toBeGreaterThan(closeAt);
    expect(fn).not.toContain('setExportOpen(true)');
  });

  it('同步锁防止连点重复触发导出', () => {
    const fn = sliceBetween(reader, 'const runExport = async () => {', 'const downloadExport =');
    // 锁必须在第一个 await 之前同步置位，否则连点会并发导出
    const lockAt = fn.indexOf('exportLock.current = true');
    const awaitAt = fn.indexOf('await api.exportAlbum');
    expect(lockAt).toBeGreaterThanOrEqual(0);
    expect(awaitAt).toBeGreaterThan(lockAt);
    expect(fn).toContain('if (!id || exportLock.current) return;');
    expect(fn).toContain('exportLock.current = false');
    expect(reader).toContain('const exportLock = useRef(false);');
    // 导出期间禁用入口，避免重复提交
    expect(reader).toContain('disabled={exporting}');
    expect(reader).toContain('{exporting ? \'正在生成…\' : \'导出 PDF\'}');
  });

  it('导出完成后单独弹提示，由用户点击下载，而不是异步自动下载', () => {
    const fn = sliceBetween(reader, 'const runExport = async () => {', 'const downloadExport =');
    expect(fn).toContain('setExportResult({ downloadUrl: result.downloadUrl, fileName: result.fileName, preset: result.preset })');
    // 成功提示里有可点击的下载按钮
    expect(reader).toContain('role="dialog" aria-label="PDF 已生成"');
    expect(reader).toContain('onClick={downloadExport}');
    expect(reader).toContain('下载 PDF');
  });

  it('下载发生在用户手势里，通过临时 a 标签带 download 文件名', () => {
    const fn = sliceBetween(reader, 'const downloadExport = () => {', 'if (detailQuery.isLoading)');
    expect(fn).toContain("document.createElement('a')");
    expect(fn).toContain('link.download = exportResult.fileName');
    expect(fn).toContain('link.click()');
    expect(fn).toContain('link.remove()');
    // 下载后收起提示并给出反馈
    expect(fn).toContain('setExportResult(null)');
    expect(fn).toContain('toast(');
  });

  it('导出失败时给出错误提示并可重试', () => {
    const fn = sliceBetween(reader, 'const runExport = async () => {', 'const downloadExport =');
    expect(fn).toContain('setExportError((err as ApiError).message)');
    expect(reader).toContain('role="dialog" aria-label="导出失败"');
    const retry = sliceBetween(reader, 'aria-label="导出失败"', '</div>');
    expect(retry).toContain('重试');
    expect(retry).toContain('onClick={() => void runExport()}');
  });

  it('Escape 优先关闭导出相关弹窗，最后才返回书架', () => {
    const fn = sliceBetween(reader, "if (event.key === 'Escape') {", 'window.addEventListener');
    const errorAt = fn.indexOf('if (exportError) setExportError(null);');
    const resultAt = fn.indexOf('else if (exportResult) setExportResult(null);');
    const openAt = fn.indexOf('else if (exportOpen) setExportOpen(false);');
    const leaveAt = fn.indexOf("else navigate('/albums');");
    expect(errorAt).toBeGreaterThanOrEqual(0);
    expect(resultAt).toBeGreaterThan(errorAt);
    expect(openAt).toBeGreaterThan(resultAt);
    expect(leaveAt).toBeGreaterThan(openAt);
  });
});
