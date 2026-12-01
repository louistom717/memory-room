import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { browserOpenCommand } from '../../src/server/openBrowser.ts';

const index = readFileSync(new URL('../../src/server/index.ts', import.meta.url), 'utf8');

describe('按平台打开浏览器', () => {
  it('macOS 用 open，Windows 经 cmd /c start，Linux 用 xdg-open', () => {
    const url = 'http://127.0.0.1:5178';
    expect(browserOpenCommand('darwin', url)).toEqual({ command: 'open', args: [url] });
    expect(browserOpenCommand('win32', url)).toEqual({
      command: 'cmd',
      args: ['/c', 'start', '', url],
    });
    expect(browserOpenCommand('linux', url)).toEqual({ command: 'xdg-open', args: [url] });
  });

  it('启动入口统一走 openBrowser，不再硬编码 Windows 的 start 命令', () => {
    expect(index).toContain("from './openBrowser.ts'");
    expect(index).toContain('openBrowser(`http://${HOST}:${actualPort}`)');
    expect(index).not.toContain('start ""');
  });
});
