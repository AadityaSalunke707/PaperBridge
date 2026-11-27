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
      const o = (y * outW + x) * 4;
      const denominator = coeffs[6] * x + coeffs[7] * y + 1;
      const sx = (coeffs[0] * x + coeffs[1] * y + coeffs[2]) / denominator;
      const sy = (coeffs[3] * x + coeffs[4] * y + coeffs[5]) / denominator;
      if (
        !Number.isFinite(sx) ||
        !Number.isFinite(sy) ||
        sx < 0 ||
        sy < 0 ||
        sx >= sw ||
        sy >= sh
      ) {
        out.data[o] = 255;
        out.data[o + 1] = 255;
        out.data[o + 2] = 255;
        out.data[o + 3] = 255;
        continue;
      }

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(x0 + 1, sw - 1);
      const y1 = Math.min(y0 + 1, sh - 1);
      const dx = sx - x0;
      const dy = sy - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const topWeight = 1 - dy;
      const bottomWeight = dy;
      for (let channel = 0; channel < 3; channel += 1) {
        const top =
          srcData[i00 + channel] * (1 - dx) +
          srcData[i10 + channel] * dx;
        const bottom =
          srcData[i01 + channel] * (1 - dx) +
          srcData[i11 + channel] * dx;
        out.data[o + channel] = Math.round(
          top * topWeight + bottom * bottomWeight,
        );
      }
      out.data[o + 3] = 255;
    }
  }

  return out;
}

/** Order arbitrary 4 points clockwise, starting with the upper-left point. */
export function orderCorners(points: Point[]): Point[] {
  if (points.length !== 4) return points;
  const center = points.reduce(
    (sum, point) => ({ x: sum.x + point.x / 4, y: sum.y + point.y / 4 }),
    { x: 0, y: 0 },
  );
  const clockwise = [...points].sort(
    (a, b) =>
      Math.atan2(a.y - center.y, a.x - center.x) -
      Math.atan2(b.y - center.y, b.x - center.x),
  );
  const first = clockwise.reduce(
    (bestIndex, point, index) =>
      point.x + point.y <
      clockwise[bestIndex].x + clockwise[bestIndex].y
        ? index
        : bestIndex,
    0,
  );
  return [...clockwise.slice(first), ...clockwise.slice(0, first)];
}
