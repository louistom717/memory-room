export interface Size {
  width: number;
  height: number;
}

export interface Placement {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 把原图等比放进目标框：取较小的缩放比例，完整容纳整张照片，绝不裁切。
 * 剩余空间平均分到两侧，返回相对框左上角的偏移。
 */
export function containRect(image: Size, box: Size): Placement {
  const scale = Math.min(box.width / image.width, box.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    x: (box.width - width) / 2,
    y: (box.height - height) / 2,
    width,
    height,
  };
}
