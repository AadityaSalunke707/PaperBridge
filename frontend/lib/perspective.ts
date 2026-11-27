/**
 * Minimal local perspective correction (no cloud, no AI). Maps a
 * 4-point quadrilateral in a source image to a straight rectangle.
 * Automatic edge detection is NOT included; corners are user-set.
 */

export type Point = { x: number; y: number };

/** Solve 8x8 linear system A h = b (Gaussian elimination). */
function solve8(a: number[][], b: number[]): number[] {
  const n = 8;
  const m = a.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(m[row][col]) > Math.abs(m[pivot][col])) pivot = row;
    }
    if (Math.abs(m[pivot][col]) < 1e-12) throw new Error("singular");
    [m[col], m[pivot]] = [m[pivot], m[col]];

    const piv = m[col][col];
    for (let k = col; k <= n; k += 1) m[col][k] /= piv;

    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = m[row][col];
      for (let k = col; k <= n; k += 1) m[row][k] -= factor * m[col][k];
    }
  }

  return m.map((row) => row[n]);
}

/**
 * Homography mapping `from` quad → `to` quad. Returns 8 coeffs
 * [a,b,c,d,e,f,g,h] where x'=(a x + b y + c)/(g x + h y + 1),
 * y'=(d x + e y + f)/(g x + h y + 1).
 */
export function perspectiveCoeffs(from: Point[], to: Point[]): number[] {
  const a: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i += 1) {
    const { x, y } = from[i];
    const { x: X, y: Y } = to[i];
    a.push([x, y, 1, 0, 0, 0, -X * x, -X * y]);
    b.push(X);
    a.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]);
    b.push(Y);
  }

  return solve8(a, b);
}

function applyCoeffs(c: number[], x: number, y: number): Point {
  const denom = c[6] * x + c[7] * y + 1;
  return { x: (c[0] * x + c[1] * y + c[2]) / denom, y: (c[3] * x + c[4] * y + c[5]) / denom };
}

function bilinear(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  channel: number,
): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, w - 1);
  const y1 = Math.min(y0 + 1, h - 1);
  const dx = x - x0;
  const dy = y - y0;

  const px = (xx: number, yy: number) => {
    if (xx < 0 || yy < 0 || xx >= w || yy >= h) return 255; // pad white
    return data[(yy * w + xx) * 4 + channel];
  };

  const top = px(x0, y0) * (1 - dx) + px(x1, y0) * dx;
  const bottom = px(x0, y1) * (1 - dx) + px(x1, y1) * dx;
  return Math.round(top * (1 - dy) + bottom * dy);
}

/**
 * Warp `source` so `corners` (ordered TL, TR, BR, BL, in source px)
 * fill a straight `outW`x`outH` rectangle. High quality; no
 * reconstruction of wording; bilinear sampling. Local, no network.
 */
export function warpPerspective(
  source: ImageData,
  corners: Point[],
  outW: number,
  outH: number,
): ImageData {
  const ordered = orderCorners(corners);
  const dst: Point[] = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  // inverse map: output px → source px (dst→src coefficients)
  const coeffs = perspectiveCoeffs(dst, ordered);

  const out = new ImageData(outW, outH);
  const srcData = source.data;
  const sw = source.width;
  const sh = source.height;

  for (let y = 0; y < outH; y += 1) {
    for (let x = 0; x < outW; x += 1) {
      const s = applyCoeffs(coeffs, x, y);
      const o = (y * outW + x) * 4;
      out.data[o] = bilinear(srcData, sw, sh, s.x, s.y, 0);
      out.data[o + 1] = bilinear(srcData, sw, sh, s.x, s.y, 1);
      out.data[o + 2] = bilinear(srcData, sw, sh, s.x, s.y, 2);
      out.data[o + 3] = 255;
    }
  }

  return out;
}

/** Order arbitrary 4 points to TL, TR, BR, BL. */
export function orderCorners(points: Point[]): Point[] {
  if (points.length !== 4) return points;
  const sorted = [...points].sort((a, b) => a.y - b.y);
  const top = sorted.slice(0, 2).sort((a, b) => a.x - b.x);
  const bottom = sorted.slice(2).sort((a, b) => a.x - b.x);
  return [top[0], top[1], bottom[1], bottom[0]];
}
