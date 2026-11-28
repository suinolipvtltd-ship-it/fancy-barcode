"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

export interface BarcodeScannerProps {
  open: boolean;
  /** "add" scans straight into the bill; "check" just looks up stock. */
  mode: "add" | "check";
  onClose: () => void;
  onDetect: (code: string) => void;
}

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

/** Formats we care about: label barcodes (CODE128), retail EAN/UPC, and QR. */
const CANDIDATE_FORMATS = [
  "code_128",
  "code_39",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "itf",
  "qr_code",
];

export default function BarcodeScanner({
  open,
  mode,
  onClose,
  onDetect,
}: BarcodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onDetectRef = useRef(onDetect);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");

  // Keep the latest callback without restarting the camera effect.
  useEffect(() => {
    onDetectRef.current = onDetect;
  }, [onDetect]);

  useEffect(() => {
    if (!open) return;

    const video = videoRef.current;    let stream: MediaStream | null = null;
    let interval: number | null = null;
    let cancelled = false;

    const stopCamera = () => {
      if (interval !== null) {
        window.clearInterval(interval);
        interval = null;
      }
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      if (video) video.srcObject = null;
    };

    const start = async () => {
      const Detector = (
        window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
      ).BarcodeDetector;

      if (!Detector) {
        setCameraError(
          "Live camera scanning is not available in this browser. Type the barcode or SKU below.",
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (cancelled) {
          stopCamera();
          return;
        }

        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }

        let formats: string[] | undefined;
        try {
          const supported = await Detector.getSupportedFormats?.();
          if (supported) {
            const wanted = supported.filter((format) =>
              CANDIDATE_FORMATS.includes(format),
            );
            if (wanted.length > 0) formats = wanted;
          }
        } catch {
          // getSupportedFormats is optional — fall back to all formats.
        }

        const detector = new Detector(formats ? { formats } : undefined);

        interval = window.setInterval(async () => {
          if (cancelled || !video || video.readyState < 2) return;
          try {
            const found = await detector.detect(video);
            const value = found[0]?.rawValue?.trim();
            if (value) {
              cancelled = true;
              stopCamera();
              setCameraError(null);
              onDetectRef.current(value);
            }
          } catch {
            // Frame not ready yet — keep trying.
          }
        }, 300);
      } catch {
        if (!cancelled) {
          setCameraError(
            "Could not access the camera. Allow camera permission, or type the code below.",
          );
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open]);
  if (!open) return null;

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = manualCode.trim();
    if (code) onDetect(code);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "add" ? "Scan product barcode" : "Scan to check stock"}
    >
      <div className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900">
            {mode === "add" ? "Scan to add to bill" : "Scan to check availability"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-sm text-gray-500 hover:bg-gray-100"
            aria-label="Close scanner"
          >
            ✕
          </button>
        </div>

        <div className="relative overflow-hidden rounded-lg bg-black">
          <video
            ref={videoRef}
            className="h-56 w-full object-cover"
            muted
            playsInline
            aria-label="Camera preview"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80"
          />
        </div>

        <p className="mt-2 text-center text-xs text-gray-500">
          Point the camera at the product barcode.
        </p>

        {cameraError && (
          <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {cameraError}
          </p>
        )}

        <form onSubmit={handleManualSubmit} className="mt-4">
          <label
            htmlFor="manual-barcode"
            className="block text-xs font-medium text-gray-600"
          >
            Or type the barcode / SKU
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="manual-barcode"
              value={manualCode}
              onChange={(event) => setManualCode(event.target.value)}
              placeholder="e.g. LPF498B_2Y"
              autoComplete="off"
              autoFocus
              className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              type="submit"
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Look up
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
