/**
 * onnxruntime-node 1.20.1 的 npm 包里没有附带 dist/index.d.ts（types 字段指向的文件不存在），
 * 这里只声明本模块实际用到的部分，避免为一个不完整的类型包引入额外依赖。
 */
declare module 'onnxruntime-node' {
  export type TensorType = 'float32' | 'float64' | 'int32' | 'int64' | 'uint8' | 'bool';

  export class Tensor {
    constructor(type: TensorType, data: Float32Array | Int32Array | BigInt64Array | Uint8Array, dims: readonly number[]);
    readonly type: TensorType;
    readonly dims: readonly number[];
    readonly data: Float32Array & Int32Array & BigInt64Array & Uint8Array;
  }

  export interface SessionRunFeeds {
    [inputName: string]: Tensor;
  }

  export interface SessionRunOutputs {
    [outputName: string]: Tensor;
  }

  export interface SessionOptions {
    intraOpNumThreads?: number;
    interOpNumThreads?: number;
    executionMode?: 'sequential' | 'parallel';
    graphOptimizationLevel?: 'disabled' | 'basic' | 'extended' | 'all';
    enableCpuMemArena?: boolean;
    enableMemPattern?: boolean;
    logSeverityLevel?: 0 | 1 | 2 | 3 | 4;
  }

  export interface InferenceSession {
    readonly inputNames: readonly string[];
    readonly outputNames: readonly string[];
    run(feeds: SessionRunFeeds): Promise<SessionRunOutputs>;
    release?(): Promise<void>;
  }

  export const InferenceSession: {
    create(modelPath: string, options?: SessionOptions): Promise<InferenceSession>;
  };

  export const env: {
    readonly versions?: { readonly node?: string };
  };
}
