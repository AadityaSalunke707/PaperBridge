import assert from "node:assert/strict";
import test from "node:test";

import { detectDocumentCorners } from "./document-crop";
import { warpPerspective, type Point } from "./perspective";

test("detects the page quadrilateral despite text inside the document", () => {
  const image = raster(240, 320, 32);
  const expected = [
    { x: 35, y: 24 },
    { x: 202, y: 38 },
    { x: 188, y: 294 },
    { x: 45, y: 280 },
  ];
  fillPolygon(image, expected, 245);
  fillRectangle(image, 70, 90, 165, 94, 24);
  fillRectangle(image, 68, 122, 170, 126, 24);
  fillRectangle(image, 70, 154, 150, 158, 24);

  const corners = detectDocumentCorners(image);
  assert.ok(corners);
  for (const [index, corner] of corners.entries()) {
    assert.ok(Math.abs(corner.x - expected[index].x) <= 2);
    assert.ok(Math.abs(corner.y - expected[index].y) <= 2);
  }
});

test("leaves an image unchanged when no confident page boundary is present", () => {
  const uniform = raster(240, 320, 150);
  const touchingFrame = raster(240, 320, 32);
  const lowContrastPage = raster(240, 320, 220);
  const darkPage = raster(240, 320, 220);
  fillPolygon(
    touchingFrame,
    [
      { x: 0, y: 0 },
      { x: 239, y: 0 },
      { x: 239, y: 319 },
      { x: 0, y: 319 },
    ],
    245,
  );
  fillPolygon(
    lowContrastPage,
    [
      { x: 35, y: 24 },
      { x: 202, y: 38 },
      { x: 188, y: 294 },
      { x: 45, y: 280 },
    ],
    232,
  );
  fillPolygon(
    darkPage,
    [
      { x: 35, y: 24 },
      { x: 202, y: 38 },
      { x: 188, y: 294 },
      { x: 45, y: 280 },
    ],
    24,
  );

  assert.equal(detectDocumentCorners(uniform), null);
  assert.equal(detectDocumentCorners(touchingFrame), null);
  assert.equal(detectDocumentCorners(lowContrastPage), null);
  assert.ok(detectDocumentCorners(darkPage));
});

test("perspective correction preserves a rectangular image", () => {
  const originalConstructor = globalThis.ImageData;
  Object.defineProperty(globalThis, "ImageData", {
    configurable: true,
    writable: true,
    value: TestImageData,
  });

  try {
    const source = new TestImageData(2, 2);
    source.data.set([
      10, 20, 30, 255,
      40, 50, 60, 255,
      70, 80, 90, 255,
      100, 110, 120, 255,
    ]);
    const corners: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];

    const result = warpPerspective(source, corners, 2, 2);
    assert.deepEqual([...result.data], [...source.data]);
  } finally {
    if (originalConstructor) {
      Object.defineProperty(globalThis, "ImageData", {
        configurable: true,
        writable: true,
        value: originalConstructor,
      });
    } else {
      Reflect.deleteProperty(globalThis, "ImageData");
    }
  }
});

class TestImageData implements ImageData {
  readonly colorSpace = "srgb" as PredefinedColorSpace;
  readonly data: Uint8ClampedArray<ArrayBuffer>;

  constructor(
    public readonly width: number,
    public readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(
      new ArrayBuffer(width * height * 4),
    );
  }
}

function raster(width: number, height: number, color: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const offset = i * 4;
    data[offset] = color;
    data[offset + 1] = color;
    data[offset + 2] = color;
    data[offset + 3] = 255;
  }
  return { width, height, data };
}

function fillPolygon(
  image: ReturnType<typeof raster>,
  polygon: { x: number; y: number }[],
  color: number,
) {
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      let inside = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i];
        const b = polygon[j];
        const intersects =
          a.y > y !== b.y > y &&
          x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x;
        if (intersects) inside = !inside;
      }
      if (inside) setPixel(image, x, y, color);
    }
  }
}

function fillRectangle(
  image: ReturnType<typeof raster>,
  left: number,
  top: number,
  right: number,
  bottom: number,
  color: number,
) {
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      setPixel(image, x, y, color);
    }
  }
}

function setPixel(
  image: ReturnType<typeof raster>,
  x: number,
  y: number,
  color: number,
) {
  const offset = (y * image.width + x) * 4;
  image.data[offset] = color;
  image.data[offset + 1] = color;
  image.data[offset + 2] = color;
}
