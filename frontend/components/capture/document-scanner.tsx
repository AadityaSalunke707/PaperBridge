"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Camera, Image as ImageIcon, X } from "lucide-react";

import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { Button } from "@/components/ui/button";

/**
 * Direct camera capture. Uses the full camera frame at the highest practical
 * resolution; accepting a capture immediately returns to the document list.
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

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      setCameraMessage(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraMessage("Camera preview isn’t supported here. Use Import instead.");
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 2560 },
            aspectRatio: { ideal: 210 / 297 },
          },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraActive(true);
      } catch {
        if (!active) return;
        setCameraActive(false);
        setCameraMessage(
          "Camera access was blocked. Allow camera in your browser settings, or use Import. On iPhone, Safari requires HTTPS.",
        );
      }
    };

    void startCamera();
    return () => {
      active = false;
      stopCamera();
    };
  }, [stopCamera]);

  const close = () => {
    stopCamera();
    onClose();
  };

  const capture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) {
      setCameraMessage("The camera isn’t ready yet. Wait a moment and try again.");
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setCameraMessage("Could not capture the image. Please try again or use Import.");
      return;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraMessage("Could not capture the image. Please try again or use Import.");
          return;
        }

        const file = new File([blob], `scan-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        stopCamera();
        onAccepted(file);
        onClose();
      },
      "image/jpeg",
      0.98,
    );
  };

  return (
    <MobilePageShell className="h-[100dvh] min-h-0 overflow-hidden">
      <header className="flex shrink-0 items-center justify-between gap-3">
        <span className="text-lg font-semibold text-text-primary">
          Scan document
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={close}
          aria-label="Close scanner"
          className="size-12 rounded-xl"
        >
          <X aria-hidden="true" className="size-5" />
        </Button>
      </header>

      <p aria-live="polite" className="sr-only">
        {cameraMessage ?? (cameraActive ? "Camera ready." : "Starting camera.")}
      </p>

      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-2">
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl bg-surface-subtle">
          <div className="relative mx-auto h-full w-auto max-w-full aspect-[210/297] overflow-hidden rounded-xl border border-border">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="size-full bg-text-primary/5 object-cover"
              aria-label="A4 portrait camera preview"
            />
          </div>
        </div>

        {cameraMessage && (
          <p
            role="alert"
            className="max-h-20 shrink-0 overflow-y-auto rounded-xl border border-warning-border bg-warning-background p-3 text-sm text-warning-text"
          >
            {cameraMessage}
          </p>
        )}

        <p className="shrink-0 text-center text-sm text-text-secondary">
          Hold your phone upright and fit the whole A4 page in the frame.
        </p>

        <div className="grid shrink-0 grid-cols-2 gap-2">
          <Button
            type="button"
            className="min-h-14 w-full rounded-xl"
            onClick={capture}
            disabled={!cameraActive}
            aria-label="Capture document"
          >
            <Camera aria-hidden="true" className="size-5" />
            Capture
          </Button>

          <Button
            type="button"
            variant="outline"
            className="min-h-14 w-full rounded-xl"
            onClick={onImportFallback}
          >
            <ImageIcon aria-hidden="true" className="size-4" />
            Import
          </Button>
        </div>
      </div>

      <canvas ref={canvasRef} className="hidden" />
    </MobilePageShell>
  );
}
