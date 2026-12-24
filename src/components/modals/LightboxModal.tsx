"use client";

import { useState } from "react";
import { X, ZoomIn, ZoomOut } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";

export function LightboxModal() {
  const lightbox = useUiStore((s) => s.lightbox);
  const closeModal = useUiStore((s) => s.closeModal);
  const [zoom, setZoom] = useState(1);

  if (!lightbox) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lightbox.alt}
      className="fixed inset-0 z-[var(--z-modal)] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mb-3 flex items-center gap-2 rounded-full border border-white/15 bg-black/60 px-3 py-1.5 text-xs text-white"
      >
        <span className="max-w-[200px] truncate font-medium">{lightbox.alt}</span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
          aria-label="Zoom out"
          className="rounded p-1 hover:bg-white/10"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <span className="font-mono text-[11px]">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
          aria-label="Zoom in"
          className="rounded p-1 hover:bg-white/10"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={closeModal}
          aria-label="Close lightbox"
          className="rounded p-1 hover:bg-white/10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={lightbox.src}
        alt={lightbox.alt}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[82vh] max-w-[92vw] rounded-xl object-contain transition-transform duration-150"
        style={{ transform: `scale(${zoom})` }}
      />
    </div>
  );
}
