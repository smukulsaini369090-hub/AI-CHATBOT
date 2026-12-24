"use client";

import { useId } from "react";
import { cn } from "@/lib/utils/tokens";

interface NexusLogoProps {
  size?: number;
  animate?: boolean;
  className?: string;
}

export function NexusLogo({ size = 28, animate = false, className }: NexusLogoProps) {
  const gradId = useId().replace(/:/g, "");

  return (
    <span
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      {animate && (
        <span
          aria-hidden="true"
          className="absolute inset-[-3px] animate-spin rounded-full border border-transparent border-t-[var(--accent-base)] border-r-[var(--status-cyan)]"
          style={{ animationDuration: "1.8s" }}
        />
      )}
      <svg
        width={size}
        height={size}
        viewBox="0 0 128 128"
        fill="none"
        role="img"
        aria-label="Nexus AI 3D"
      >
        <defs>
          <linearGradient id={gradId} x1="24" y1="20" x2="104" y2="108" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#818CF8" />
            <stop offset="50%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#34D399" />
          </linearGradient>
        </defs>
        <rect width="128" height="128" rx="28" fill="var(--bg-surface-2)" />
        <rect x="2" y="2" width="124" height="124" rx="26" stroke="var(--border-strong)" strokeWidth="2.5" />
        <path
          d="M64 20L100 41V85L64 106L28 85V41L64 20Z"
          stroke={`url(#${gradId})`}
          strokeWidth="6.5"
          strokeLinejoin="round"
        />
        <path
          d="M46 80V48L82 80V48"
          stroke={`url(#${gradId})`}
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
