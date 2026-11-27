"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Camera, Image as ImageIcon, X } from "lucide-react";

import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { Button } from "@/components/ui/button";
import { orderCorners, warpPerspective, type Point } from "@/lib/perspective";

/**
 * Mobile document scanner (passport/ID style). Capture → manual
 * corner adjustment → perspective-corrected preview → accept.
 *
 * REALITY (not simulated): browser capture + LOCAL canvas processing
 * only. **No automatic document-edge/corner detection** — corners are
 * user-set; `Capture` grabs the frame; you adjust; we warp. No cloud
 * image service, no OCR, no reconstruction. Original always kept.
 *
 * iPhone Safari: `getUserMedia` needs HTTPS + camera permission +
 * `<video playsInline muted>`; `capture="environment"` fallback +
 * Import always available; tracks released; object URLs revoked.
 *
 * NOT a separate upload/extraction flow — accepted image goes back
 * through `onAccepted` (caller wires existing document selection).
 */
export function DocumentScanner({
  onAccepted,
  onClose,
  onImportFallback,
}: {
  onAccepted: (file: File) => void;
  onClose: () => void;
  onImportFallback: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const [phase, setPhase] = useState<"camera" | "adjust" | "preview">("camera");

  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [original, setOriginal] = useState<ImageData | null>(null);
  const [originalSize, setOriginalSize] = useState<{ w: number; h: number } | null>(null);
  const [corners, setCorners] = useState<Point[]>([]);
  const [preparedUrl, setPreparedUrl] = useState<string | null>(null);
  const [preparedFile, setPreparedFile] = useState<File | null>(null);
  const [viewOriginal, setViewOriginal] = useState(false);

  const originalUrlRef = useRef<string | null>(null);
  const preparedUrlRef = useRef<string | null>(null);

  /* ---------- camera lifecycle ---------- */

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraMessage(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraMessage("Camera preview isn’t supported here. Use Import instead.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } }, // prefer rear camera
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraActive(true);
    } catch {
      // denied permission / no camera / insecure context
      setCameraActive(false);
      setCameraMessage(
        "Camera access was blocked. Allow camera in your browser settings, or use Import. " +
          "On iPhone, Safari requires HTTPS for camera.",
      );
    }
  }, []);

  useEffect(() => {
    // camera stream setup genuinely requires setState after async getUserMedia
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void startCamera();
    return () => {
      stopCamera();
      if (originalUrlRef.current) URL.revokeObjectURL(originalUrlRef.current);
      if (preparedUrlRef.current) URL.revokeObjectURL(preparedUrlRef.current);
    };
  }, [startCamera, stopCamera]);

  const close = () => {
    stopCamera();
    onClose();
  };

  /* ---------- capture ---------- */

  const resetFrame = () => {
    if (originalUrlRef.current) URL.revokeObjectURL(originalUrlRef.current);
    if (preparedUrlRef.current) URL.revokeObjectURL(preparedUrlRef.current);
    originalUrlRef.current = null;
    preparedUrlRef.current = null;
    setOriginalUrl(null);
    setPreparedUrl(null);
    setPreparedFile(null);
  };

  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;

    const w = video.videoWidth;
    const h = video.videoHeight;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const url = canvas.toDataURL("image/jpeg", 0.95); // not aggressively compressed

    if (originalUrlRef.current) URL.revokeObjectURL(originalUrlRef.current);
    // canvas data URL isn't a blob URL; revoke not needed but track anyway
    originalUrlRef.current = null;

    setOriginal(imageData);
    setOriginalSize({ w, h });
    setOriginalUrl(url);
    // Default corners = inset frame; NOT auto edge detection. User adjusts.
    const inset = Math.round(Math.min(w, h) * 0.06);
    setCorners([
      { x: inset, y: inset },
      { x: w - inset, y: inset },
      { x: w - inset, y: h - inset },
      { x: inset, y: h - inset },
    ]);
    setPhase("adjust");
  };

  /* ---------- perspective ---------- */

  const applyWarp = useCallback(() => {
    if (!original || !originalSize || corners.length !== 4) return;

    const ordered = orderCorners(corners);
    const [tl, tr, br, bl] = ordered;
    const widthTop = dist(tl, tr);
    const widthBottom = dist(bl, br);
    const heightLeft = dist(tl, bl);
    const heightRight = dist(tr, br);
    const outW = Math.max(1, Math.round(Math.max(widthTop, widthBottom)));
    const outH = Math.max(1, Math.round(Math.max(heightLeft, heightRight)));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const warped = warpPerspective(original, ordered, outW, outH);
    ctx.putImageData(warped, 0, 0);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.95); // preserve readability
    if (preparedUrlRef.current) URL.revokeObjectURL(preparedUrlRef.current);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `scan-${Date.now()}.jpg`, { type: "image/jpeg" });
        setPreparedFile(file);
        const objUrl = URL.createObjectURL(blob);
        preparedUrlRef.current = objUrl;
      },
      "image/jpeg",
      0.95,
    );

    setPreparedUrl(dataUrl);
    setPhase("preview");
  }, [original, originalSize, corners]);

  /* ---------- actions ---------- */

  const retake = () => {
    resetFrame();
    setPhase("camera");
  };

  const useScan = () => {
    if (!preparedFile) return;
    stopCamera();
    onAccepted(preparedFile); // existing document-selection path
    onClose();
  };

  const count = phase;

  return (
    <MobilePageShell className="pt-3">
      <header className="flex items-center justify-between gap-3">
        <span className="text-lg font-semibold text-text-primary">Scan document</span>
        <Button type="button" variant="ghost" size="icon" onClick={close} aria-label="Close scanner" className="size-12 rounded-xl">
          <X aria-hidden="true" className="size-5" />
        </Button>
      </header>

      {/* status live region; no keyboard focus theft */}
      <p aria-live="polite" className="sr-only">{phaseMessage(phase, cameraMessage)}</p>

      {phase === "camera" && (
        <div className="mt-4">
          <div className="relative overflow-hidden rounded-2xl border border-border bg-surface-subtle">
            {/* Camera preview where supported. */}
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="aspect-[3/4] w-full bg-text-primary/5 object-cover"
              aria-label="Camera preview"
            />
            {/* Simple positioning guides — NOT edge detection. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-6 rounded-xl border-2 border-dashed border-primary/70" />
            {!cameraActive && (
              <p className="absolute inset-x-4 bottom-4 rounded-xl bg-surface/90 p-3 text-center text-sm text-text-secondary">
                Position the whole page inside the frame.
              </p>
            )}
          </div>

          {cameraMessage && (
            <p role="alert" className="mt-3 rounded-xl border border-warning-border bg-warning-background p-3 text-sm text-warning-text">
              {cameraMessage}
            </p>
          )}

          <p className="mt-3 text-center text-sm text-text-secondary">
            Fit the document inside the frame. Capture manually when ready.
          </p>

          {/* clear manual capture */}
          <Button type="button" className="mt-4 min-h-14 w-full rounded-xl" onClick={captureFrame} disabled={!cameraActive} aria-label="Capture document">
            <Camera aria-hidden="true" className="size-5" />
            Capture
          </Button>

          {/* import fallback */}
          <Button type="button" variant="outline" className="mt-3 min-h-12 w-full rounded-xl" onClick={onImportFallback}>
            <ImageIcon aria-hidden="true" className="size-4" />
            Import instead
          </Button>

        </div>
      )}

      {phase === "adjust" && originalUrl && originalSize && (
        <AdjustCorners
          imageUrl={originalUrl}
          imageSize={originalSize}
          corners={corners}
          onChange={setCorners}
          onApply={applyWarp}
          onRetake={retake}
          onUseOriginal={() => { setCorners([{x:0,y:0},{x:originalSize.w,y:0},{x:originalSize.w,y:originalSize.h},{x:0,y:originalSize.h}]); }}
        />
      )}

      {phase === "preview" && preparedUrl && (
        <div className="mt-4">
          <p className="text-sm font-semibold text-text-primary">Prepared scan</p>
          <div className="mt-2 grid grid-cols-1 gap-2">
            <figure className="rounded-2xl border border-border bg-surface p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={viewOriginal && originalUrl ? originalUrl : preparedUrl} alt="Prepared scan preview" className="max-h-[55dvh] w-full rounded-xl object-contain" />
              <figcaption className="mt-1 text-center text-xs text-text-secondary">
                {viewOriginal ? "Original" : "Perspective-corrected"}
              </figcaption>
            </figure>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Button type="button" className="min-h-12 flex-1 rounded-xl" onClick={useScan} disabled={!preparedFile}>Use scan</Button>
            <Button type="button" variant="outline" className="min-h-12 flex-1 rounded-xl" onClick={() => setPhase("adjust")}>Adjust corners</Button>
            <Button type="button" variant="outline" className="min-h-12 flex-1 rounded-xl" onClick={retake}>Retake</Button>
          </div>
          {/* allow viewing original to check cropping */}
          <Button type="button" variant="ghost" className="mt-2 min-h-12 w-full rounded-xl" onClick={() => setViewOriginal((v) => !v)}>
            {viewOriginal ? "View prepared" : "View original"}
          </Button>
          <p className="mt-2 text-center text-xs text-text-secondary">
            Check edges and small print. Nothing was removed automatically.
          </p>
        </div>
      )}

      {/* back/close */}
      <Button type="button" variant="ghost" className="mt-6 min-h-12 w-full rounded-xl" onClick={close}>
        <span aria-hidden="true">{count === "camera" ? "Back" : "Cancel"}</span> — back to documents
      </Button>

      <canvas ref={canvasRef} className="hidden" />
    </MobilePageShell>
  );
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function phaseMessage(phase: string, cameraMessage: string | null): string {
  if (cameraMessage) return cameraMessage;
  if (phase === "camera") return "Camera ready. Position document and capture.";
  if (phase === "adjust") return "Adjust corners, then apply.";
  return "Prepared scan ready. Use scan, adjust, or retake.";
}

/* ---------- manual corner adjustment ---------- */

function AdjustCorners({
  imageUrl,
  imageSize,
  corners,
  onChange,
  onApply,
  onRetake,
  onUseOriginal,
}: {
  imageUrl: string;
  imageSize: { w: number; h: number };
  corners: Point[];
  onChange: (c: Point[]) => void;
  onApply: () => void;
  onRetake: () => void;
  onUseOriginal: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  const scale = useCallback(() => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return { sx: 1, sy: 1, rect: null as DOMRect | null };
    return { sx: imageSize.w / rect.width, sy: imageSize.h / rect.height, rect };
  }, [imageSize]);

  const onPointerMove = (e: React.PointerEvent) => {
    if (dragging === null) return;
    const { sx, sy, rect } = scale();
    if (!rect) return;
    const x = Math.min(imageSize.w, Math.max(0, (e.clientX - rect.left) * sx));
    const y = Math.min(imageSize.h, Math.max(0, (e.clientY - rect.top) * sy));
    const next = [...corners];
    next[dragging] = { x, y };
    onChange(orderCorners(next));
  };

  return (
    <div className="mt-4">
      <p className="text-sm text-text-secondary">Drag the four corners to the page edges. We never discard edges silently.</p>
      <div
        ref={boxRef}
        className="relative mt-2 touch-none overflow-hidden rounded-2xl border border-border bg-surface"
        style={{ aspectRatio: `${imageSize.w} / ${imageSize.h}` }}
        onPointerMove={onPointerMove}
        onPointerUp={() => setDragging(null)}
        onPointerLeave={() => setDragging(null)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageUrl} alt="Original to adjust" className="size-full object-contain" />
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full">
          <polygon
            points={corners.map((c) => `${(c.x / imageSize.w) * 100}%,${(c.y / imageSize.h) * 100}%`).join(" ")}
            className="fill-primary/10 stroke-primary"
            strokeWidth={1}
          />
        </svg>
        {corners.map((c, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Corner ${i + 1}`}
            className="absolute size-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-surface shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ left: `${(c.x / imageSize.w) * 100}%`, top: `${(c.y / imageSize.h) * 100}%`, touchAction: "none" }}
            onPointerDown={(e) => { e.preventDefault(); (e.target as Element).setPointerCapture?.(e.pointerId); setDragging(i); }}
          />
        ))}
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <Button type="button" className="min-h-12 flex-1 rounded-xl" onClick={onApply}>Apply corners</Button>
        <Button type="button" variant="outline" className="min-h-12 flex-1 rounded-xl" onClick={onUseOriginal}>Use full image</Button>
        <Button type="button" variant="outline" className="min-h-12 flex-1 rounded-xl" onClick={onRetake}>Retake</Button>
      </div>
    </div>
  );
}
