import { orderCorners, warpPerspective, type Point } from "@/lib/perspective";

type RasterImage = {
  data: Uint8ClampedArray;
  width: number;
  height: number;
};

export type AutoCropResult = {
  file: File;
  status: "cropped" | "not-detected" | "failed" | "not-image";
};

const MAX_ANALYSIS_DIMENSION = 2200;

export function detectDocumentCorners(image: RasterImage): Point[] | null {
  const { data, width, height } = image;
  if (
    width < 40 ||
    height < 40 ||
    data.length !== width * height * 4
  ) {
    return null;
  }

  const luminance = new Float32Array(width * height);
  for (let i = 0; i < luminance.length; i += 1) {
    const offset = i * 4;
    const alpha = data[offset + 3] / 255;
    const pixelLuminance =
      data[offset] * 0.299 +
      data[offset + 1] * 0.587 +
      data[offset + 2] * 0.114;
    luminance[i] = pixelLuminance * alpha + 255 * (1 - alpha);
  }

  const borderValues = getBorderLuminance(luminance, width, height);
  const background = median(borderValues);
  const deviation = median(
    borderValues.map((value) => Math.abs(value - background)),
  );
  const threshold = Math.min(80, Math.max(20, deviation * 3 + 8));
  const minimumArea = width * height * 0.2;
  let best: { corners: Point[]; area: number } | null = null;

  for (const polarity of [1, -1]) {
    const mask = new Uint8Array(luminance.length);
    for (let i = 0; i < luminance.length; i += 1) {
      if (polarity * (luminance[i] - background) >= threshold) {
        mask[i] = 1;
      }
    }

    const component = largestInteriorComponent(
      mask,
      width,
      height,
      minimumArea,
    );
    if (!component) continue;

    const hull = convexHull(component.boundary);
    const corners = extremaCorners(hull);
    if (!corners || !isPlausibleDocument(corners, width, height)) continue;

    const area = polygonArea(corners);
    if (!best || area > best.area) best = { corners, area };
  }

  return best?.corners ?? null;
}

export async function autoCropDocument(file: File): Promise<AutoCropResult> {
  if (!isRasterImage(file)) return { file, status: "not-image" };

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      MAX_ANALYSIS_DIMENSION / Math.max(bitmap.width, bitmap.height),
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const source = document.createElement("canvas");
    source.width = width;
    source.height = height;
    const sourceContext = source.getContext("2d", {
      willReadFrequently: true,
    });
    if (!sourceContext) return { file, status: "failed" };

    sourceContext.drawImage(bitmap, 0, 0, width, height);
    const sourcePixels = sourceContext.getImageData(0, 0, width, height);
    const corners = detectDocumentCorners(sourcePixels);
    if (!corners) return { file, status: "not-detected" };

    const outputWidth = Math.round(
      Math.max(distance(corners[0], corners[1]), distance(corners[3], corners[2])),
    );
    const outputHeight = Math.round(
      Math.max(distance(corners[0], corners[3]), distance(corners[1], corners[2])),
    );
    if (outputWidth < 32 || outputHeight < 32) {
      return { file, status: "not-detected" };
    }

    const output = document.createElement("canvas");
    output.width = outputWidth;
    output.height = outputHeight;
    const outputContext = output.getContext("2d");
    if (!outputContext) return { file, status: "failed" };

    outputContext.putImageData(
      warpPerspective(sourcePixels, corners, outputWidth, outputHeight),
      0,
      0,
    );

    const blob = await new Promise<Blob | null>((resolve) =>
      output.toBlob(resolve, "image/jpeg", 0.96),
    );
    if (!blob) return { file, status: "failed" };

    return {
      file: new File([blob], jpegFileName(file.name), {
        type: "image/jpeg",
        lastModified: file.lastModified,
      }),
      status: "cropped",
    };
  } catch {
    return { file, status: "failed" };
  } finally {
    bitmap?.close();
  }
}

function isRasterImage(file: File): boolean {
  const type = file.type.toLowerCase();
  return (
    type === "image/jpeg" ||
    type === "image/png" ||
    /\.(?:jpe?g|png)$/i.test(file.name)
  );
}

function jpegFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "") || "document";
  return `${base}.jpg`;
}

function getBorderLuminance(
  luminance: Float32Array,
  width: number,
  height: number,
): number[] {
  const values: number[] = [];
  const stride = Math.max(1, Math.floor(Math.min(width, height) / 100));
  const border = Math.max(1, Math.floor(Math.min(width, height) / 80));

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      if (
        x < border ||
        x >= width - border ||
        y < border ||
        y >= height - border
      ) {
        values.push(luminance[y * width + x]);
      }
    }
  }

  return values;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function largestInteriorComponent(
  mask: Uint8Array,
  width: number,
  height: number,
  minimumArea: number,
): { area: number; boundary: Point[] } | null {
  const visited = new Uint8Array(mask.length);
  const queue = new Int32Array(mask.length);
  let best: { area: number; boundary: Point[] } | null = null;

  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || visited[start]) continue;

    let head = 0;
    let tail = 0;
    let touchesEdge = false;
    queue[tail++] = start;
    visited[start] = 1;

    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = Math.floor(index / width);
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        touchesEdge = true;
      }

      const up = index - width;
      const down = index + width;
      const left = x > 0 ? index - 1 : -1;
      const right = x < width - 1 ? index + 1 : -1;
      if (mask[up] && !visited[up]) {
        visited[up] = 1;
        queue[tail++] = up;
      }
      if (mask[down] && !visited[down]) {
        visited[down] = 1;
        queue[tail++] = down;
      }
      if (left >= 0 && mask[left] && !visited[left]) {
        visited[left] = 1;
        queue[tail++] = left;
      }
      if (right >= 0 && mask[right] && !visited[right]) {
        visited[right] = 1;
        queue[tail++] = right;
      }
    }

    if (touchesEdge || tail < minimumArea || (best && tail <= best.area)) {
      continue;
    }

    const boundary: Point[] = [];
    for (let i = 0; i < tail; i += 1) {
      const index = queue[i];
      const x = index % width;
      const y = Math.floor(index / width);
      if (
        (x + y) % 2 === 0 &&
        (x === 0 ||
          y === 0 ||
          x === width - 1 ||
          y === height - 1 ||
          !mask[index - 1] ||
          !mask[index + 1] ||
          !mask[index - width] ||
          !mask[index + width])
      ) {
        boundary.push({ x, y });
      }
    }

    best = { area: tail, boundary };
  }

  return best;
}

function convexHull(points: Point[]): Point[] {
  if (points.length < 4) return points;
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const lower: Point[] = [];
  const upper: Point[] = [];

  for (const point of sorted) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0
    ) {
      lower.pop();
    }
    lower.push(point);
  }

  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const point = sorted[i];
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0
    ) {
      upper.pop();
    }
    upper.push(point);
  }

  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function extremaCorners(hull: Point[]): Point[] | null {
  if (hull.length < 4) return null;
  const tl = hull.reduce((best, point) =>
    point.x + point.y < best.x + best.y ? point : best,
  );
  const tr = hull.reduce((best, point) =>
    point.x - point.y > best.x - best.y ? point : best,
  );
  const br = hull.reduce((best, point) =>
    point.x + point.y > best.x + best.y ? point : best,
  );
  const bl = hull.reduce((best, point) =>
    point.x - point.y < best.x - best.y ? point : best,
  );
  const corners = orderCorners([tl, tr, br, bl]);
  const unique = new Set(corners.map((point) => `${point.x},${point.y}`));
  return unique.size === 4 ? corners : null;
}

function isPlausibleDocument(
  corners: Point[],
  width: number,
  height: number,
): boolean {
  if (corners.length !== 4) return false;
  if (
    corners.some(
      ({ x, y }) =>
        x < width * 0.005 ||
        x > width * 0.995 ||
        y < height * 0.005 ||
        y > height * 0.995,
    )
  ) {
    return false;
  }

  const area = polygonArea(corners);
  const imageArea = width * height;
  if (area < imageArea * 0.2 || area > imageArea * 0.98) return false;

  const top = distance(corners[0], corners[1]);
  const right = distance(corners[1], corners[2]);
  const bottom = distance(corners[2], corners[3]);
  const left = distance(corners[3], corners[0]);
  const shortSide = Math.min(width, height);
  if (Math.min(top, right, bottom, left) < shortSide * 0.08) return false;

  const aspect = Math.max((top + bottom) / 2, (left + right) / 2) /
    Math.min((top + bottom) / 2, (left + right) / 2);
  if (aspect < 1.05 || aspect > 2.2) return false;

  const turns = corners.map((point, index) =>
    cross(point, corners[(index + 1) % 4], corners[(index + 2) % 4]),
  );
  return turns.every((turn) => turn > 0) || turns.every((turn) => turn < 0);
}

function polygonArea(points: Point[]): number {
  return Math.abs(
    points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2,
  );
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
