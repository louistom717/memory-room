import { execFile } from 'node:child_process';

/**
 * 各平台打开默认浏览器的命令。
 * Windows 的 start 是 cmd 内建命令，必须经 cmd /c 调用；macOS 用 open；其余按 Linux 处理用 xdg-open。
 * 抽成纯函数方便单测，运行时不拼接 shell 字符串。
 */
export function browserOpenCommand(
  platform: NodeJS.Platform,
  url: string,
): { command: string; args: string[] } {
  if (platform === 'darwin') return { command: 'open', args: [url] };
  if (platform === 'win32') return { command: 'cmd', args: ['/c', 'start', '', url] };
  return { command: 'xdg-open', args: [url] };
}

/** 启动后打开浏览器；打开失败只忽略（例如无桌面环境的构建机），不影响本地服务。 */
export function openBrowser(url: string, platform: NodeJS.Platform = process.platform): void {
  const { command, args } = browserOpenCommand(platform, url);
  execFile(command, args, () => undefined);
}
