/** 端口被占用时依次向后顺延，直到找到可用端口。 */

export function isPortInUse(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as NodeJS.ErrnoException).code === 'EADDRINUSE'
  );
}

/**
 * 从 startPort 开始尝试监听，遇到 EADDRINUSE 就尝试下一个端口。
 * 其它错误（权限不足等）直接抛出，避免无意义地扫端口。
 */
export async function listenWithFallback(
  listen: (port: number) => Promise<unknown>,
  startPort: number,
  options: { attempts?: number } = {},
): Promise<number> {
  const first = Math.max(1, Math.floor(startPort) || 1);
  const attempts = Math.max(1, Math.floor(options.attempts ?? 50));
  for (let offset = 0; offset < attempts; offset += 1) {
    const port = first + offset;
    try {
      await listen(port);
      return port;
    } catch (error) {
      if (!isPortInUse(error)) throw error;
    }
  }
  throw new Error(`端口 ${first}～${first + attempts - 1} 均被占用，请关闭占用程序后重试`);
}
