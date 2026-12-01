/** scripts/package-macos.mjs 的类型声明（打包脚本本身用纯 JS，便于 npm prune 后直接用 node 运行）。 */

export const MAC_PACKAGE_PREFIX: string;
export const MAC_START_FILE: string;
export const MAC_README_FILE: string;
export const MAC_TOP_LEVEL: string[];
export const REQUIRED_DIST_ASSETS: string[];

export function packagePrefix(arch: string): string;
export function sharpDarwinPackage(root: string, arch: string): Promise<string>;
export function assertMacPlatformModules(root: string, arch: string): Promise<string>;
export function assertOfflineAssets(distDir: string): Promise<void>;
export function assertStageLayout(stageDir: string): Promise<void>;

export function prepareMacStage(options: {
  root?: string;
  stageParent: string;
  arch: string;
  nodeBin?: string;
  skipPlatformCheck?: boolean;
}): Promise<{ stageDir: string; prefix: string }>;

export function createMacZip(stageParent: string, prefix: string, outPath: string): Promise<string>;
export function main(argv?: string[]): Promise<void>;
