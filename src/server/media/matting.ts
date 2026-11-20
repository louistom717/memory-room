import { stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import * as ort from 'onnxruntime-node';
import { StoreError } from '../store/store.ts';

/** 选型：u2netp（U²-Net 轻量版），权重 4.36 MB，输入 320×320，单张 CPU 推理约 0.25 s。 */
export const MATTING_MODEL_ID = 'u2netp';
export const MATTING_INPUT_SIZE = 320;
/** 权重随项目放在 public 下，构建时会一起进 dist；运行期只读本地文件，不联网。 */
export const MATTING_MODEL_FILE = path.join('models', 'u2netp.onnx');
/** 贴纸在墙上显示得很小，输出最长边 1600 已足够，同时控制抠图耗时与内存。 */
const MAX_OUTPUT_EDGE = 1600;
const IMAGE_MEAN = [0.485, 0.456, 0.406] as const;
const IMAGE_STD = [0.229, 0.224, 0.225] as const;
/** 前景占比低于此值说明没识别出主体，高于上限说明主体几乎铺满画面，都算抠图失败。 */
const MIN_COVERAGE = 0.004;
const MAX_COVERAGE = 0.995;
const ORIENTATION_SWAP = [5, 6, 7, 8];

export interface MattingStatus {
  model: string;
  runtime: string;
  inputSize: number;
  /** 权重文件字节数；模型缺失时为 0 */
  weightsBytes: number;
  available: boolean;
}

export interface CutoutResult {
  /** 透明背景 PNG */
  png: Buffer;
  width: number;
  height: number;
  /** 前景像素占比 0–1 */
  coverage: number;
  /** false 表示没识别出主体（或主体铺满画面），前端可提示改用原图 */
  ok: boolean;
  reason?: string;
  /** 整个抠图（预处理 + 推理 + 合成）耗时 */
  durationMs: number;
  /** 仅模型推理耗时 */
  inferenceMs: number;
}

/** 依次在 public/（开发）与 dist/（构建产物）里找权重；环境变量可覆盖，便于测试换小模型。 */
async function resolveModelFile(): Promise<string | null> {
  const override = process.env.MATTING_MODEL_PATH;
  if (override) {
    const file = path.resolve(override);
    return (await stat(file).catch(() => null)) ? file : null;
  }
  for (const root of ['public', 'dist']) {
    const file = path.resolve(process.cwd(), root, MATTING_MODEL_FILE);
    if (await stat(file).catch(() => null)) return file;
  }
  return null;
}

export async function mattingStatus(): Promise<MattingStatus> {
  const file = await resolveModelFile();
  const info = file ? await stat(file).catch(() => null) : null;
  return {
    model: MATTING_MODEL_ID,
    runtime: `onnxruntime-node ${ort.env.versions?.node ?? ''}`.trim(),
    inputSize: MATTING_INPUT_SIZE,
    weightsBytes: info?.size ?? 0,
    available: Boolean(info),
  };
}

let sessionPromise: Promise<ort.InferenceSession> | null = null;

async function createSession(): Promise<ort.InferenceSession> {
  const file = await resolveModelFile();
  if (!file) {
    throw new StoreError(
      'MATTING_MODEL_MISSING',
      `抠图模型缺失：${MATTING_MODEL_FILE}，请确认项目文件完整`,
      503,
    );
  }
  // 半核数即可跑满；线程开太多在小图上是负收益，也更容易和其它请求抢 CPU。
  const threads = Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2) || 1));
  return ort.InferenceSession.create(file, {
    intraOpNumThreads: threads,
    interOpNumThreads: 1,
    executionMode: 'sequential',
    graphOptimizationLevel: 'all',
    // 个人应用里抠图是低频操作：关掉内存池与内存复用，避免常驻几百 MB 的 arena。
    enableCpuMemArena: false,
    enableMemPattern: false,
  });
}

/** 模型只加载一次；失败不缓存，下次请求可以重试。 */
export function loadMattingSession(): Promise<ort.InferenceSession> {
  sessionPromise ??= createSession().catch((err: unknown) => {
    sessionPromise = null;
    throw err;
  });
  return sessionPromise;
}

/** 把显著图（可能含负值）线性拉伸到 0–1；全平坦时返回全 0。 */
export function normalizeSaliency(values: Float32Array | number[]): Float32Array {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  const out = new Float32Array(values.length);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max - min < 1e-6) return out;
  const span = max - min;
  for (let i = 0; i < values.length; i += 1) out[i] = (values[i] - min) / span;
  return out;
}

/** RGB（320×320 交错）→ NCHW float32，按 ImageNet 均值方差归一化。 */
export function toModelInput(rgb: Buffer): Float32Array {
  const size = MATTING_INPUT_SIZE;
  const plane = size * size;
  const out = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      out[c * plane + i] = (rgb[i * 3 + c] / 255 - IMAGE_MEAN[c]) / IMAGE_STD[c];
    }
  }
  return out;
}

/** 前景像素占比：alpha ≥ 128 视为不透明。 */
export function alphaCoverage(alpha: ArrayLike<number>): number {
  if (alpha.length === 0) return 0;
  let hit = 0;
  for (let i = 0; i < alpha.length; i += 1) if (alpha[i] >= 128) hit += 1;
  return hit / alpha.length;
}

function judgeCoverage(coverage: number): { ok: boolean; reason?: string } {
  if (coverage < MIN_COVERAGE) return { ok: false, reason: '没有识别到明显主体' };
  if (coverage > MAX_COVERAGE) return { ok: false, reason: '主体几乎铺满画面，抠图可能不准确' };
  return { ok: true };
}

/**
 * 抠出主体并合成透明背景 PNG。输入支持 JPEG / PNG / WebP / HEIC 等 sharp 能解码的格式。
 * 图片过小或无法解码时抛 400；模型缺失时抛 503。
 */
export async function cutoutImage(
  input: Buffer,
  options: { maxEdge?: number } = {},
): Promise<CutoutResult> {
  const started = performance.now();
  const session = await loadMattingSession();

  const meta = await sharp(input, { failOn: 'none' }).metadata().catch(() => null);
  if (!meta?.width || !meta?.height) {
    throw new StoreError('IMAGE_UNREADABLE', '无法读取这张图片，请换一张试试', 400);
  }
  const swap = meta.orientation !== undefined && ORIENTATION_SWAP.includes(meta.orientation);
  const sourceWidth = swap ? meta.height : meta.width;
  const sourceHeight = swap ? meta.width : meta.height;

  const maxEdge = Math.max(64, options.maxEdge ?? MAX_OUTPUT_EDGE);
  const factor = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * factor));
  const height = Math.max(1, Math.round(sourceHeight * factor));

  // 预处理：方向校正 → 拉伸到 320×320 → 去 alpha 取 RGB
  const { data: rgb } = await sharp(input, { failOn: 'none' })
    .rotate()
    .resize(MATTING_INPUT_SIZE, MATTING_INPUT_SIZE, { fit: 'fill' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const inputName = session.inputNames[0];
  const tensor = new ort.Tensor('float32', toModelInput(rgb), [
    1,
    3,
    MATTING_INPUT_SIZE,
    MATTING_INPUT_SIZE,
  ]);

  const inferenceStarted = performance.now();
  const outputs = await session.run({ [inputName]: tensor });
  const inferenceMs = Math.round(performance.now() - inferenceStarted);

  const output = outputs[session.outputNames[0]];
  if (!output) throw new StoreError('MATTING_FAILED', '抠图模型没有返回结果', 500);

  // 后处理：显著图归一化 → 0–255 掩膜 → 缩放回目标尺寸
  const normalized = normalizeSaliency(output.data as Float32Array);
  const mask = Buffer.allocUnsafe(normalized.length);
  for (let i = 0; i < normalized.length; i += 1) mask[i] = Math.round(normalized[i] * 255);

  const alpha = await sharp(mask, {
    raw: { width: MATTING_INPUT_SIZE, height: MATTING_INPUT_SIZE, channels: 1 },
  })
    .resize(width, height, { fit: 'fill' })
    // 灰度原图 resize 后 sharp 默认输出 3 通道，这里显式压成单通道 alpha
    .toColourspace('b-w')
    .raw()
    .toBuffer();

  const { data: rgba } = await sharp(input, { failOn: 'none' })
    .rotate()
    .resize(width, height, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixels = Buffer.from(rgba);
  for (let i = 0; i < width * height; i += 1) {
    const original = pixels[i * 4 + 3];
    pixels[i * 4 + 3] = original >= 255 ? alpha[i] : Math.round((alpha[i] * original) / 255);
  }

  const png = await sharp(pixels, { raw: { width, height, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toBuffer();

  const coverage = alphaCoverage(alpha);
  const verdict = judgeCoverage(coverage);
  return {
    png,
    width,
    height,
    coverage,
    ok: verdict.ok,
    reason: verdict.reason,
    durationMs: Math.round(performance.now() - started),
    inferenceMs,
  };
}
