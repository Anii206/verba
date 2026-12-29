"use client";

import { useEffect, useRef } from "react";

export function AmbientBackdrop() {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === "undefined") return;

    const finePointer = window.matchMedia(
      "(hover: hover) and (pointer: fine)"
    ).matches;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (!finePointer || reducedMotion) return;

    let rafId = 0;
    let latestX = -400;
    let latestY = -400;

    const flush = () => {
      rafId = 0;
      el.style.setProperty("--mx", `${latestX}px`);
      el.style.setProperty("--my", `${latestY}px`);
    };

    const handleMove = (e: PointerEvent) => {
      latestX = e.clientX;
      latestY = e.clientY;
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const handleLeave = () => {
      latestX = -400;
      latestY = -400;
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    document.addEventListener("mouseleave", handleLeave);

    return () => {
      window.removeEventListener("pointermove", handleMove);
      document.removeEventListener("mouseleave", handleLeave);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-testid="verba-ambient-backdrop"
      className="verba-ambient-backdrop no-print pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* 1. Crisp 64x64 Architectural Drafting Grid + 256px Crosshair Registration Marks */}
      <div className="verba-draft-vignette absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(17, 19, 29, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(17, 19, 29, 0.045) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
          }}
        />
        <svg className="absolute inset-0 h-full w-full">
          <defs>
            <pattern
              id="verba-crosshairs"
              width="256"
              height="256"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M128 123.5v9M123.5 128h9"
                stroke="rgba(17, 19, 29, 0.14)"
                strokeWidth="1"
                fill="none"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#verba-crosshairs)" />
        </svg>
      </div>

      {/* 2. Sweeping Monochrome Vector Contours (upper-left & lower-right ribbons) */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="verba-contour-drift absolute inset-0 h-full w-full"
      >
        <g
          fill="none"
          stroke="rgba(17, 19, 29, 0.065)"
          strokeWidth="1"
          strokeLinecap="round"
        >
          <path d="M-120 210 C 180 60, 440 280, 680 90 S 1120 -40, 1520 120" />
          <path d="M-120 256 C 195 106, 455 326, 695 136 S 1135 6, 1535 166" />
          <path d="M-120 302 C 210 152, 470 372, 710 182 S 1150 52, 1550 212" />
        </g>
      </svg>

      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="verba-contour-drift-reverse absolute inset-0 h-full w-full"
      >
        <g
          fill="none"
          stroke="rgba(17, 19, 29, 0.065)"
          strokeWidth="1"
          strokeLinecap="round"
        >
          <path d="M 380 940 C 640 760, 920 820, 1140 610 S 1420 430, 1600 520" />
          <path d="M 420 980 C 675 805, 955 865, 1175 655 S 1455 475, 1635 565" />
          <path d="M 460 1020 C 710 850, 990 910, 1210 700 S 1490 520, 1670 610" />
        </g>
      </svg>

      {/* 3. Desktop Fine-Pointer Cursor-Illuminated Monochrome Drafting Layer */}
      <div
        className="verba-cursor-grid absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(17, 19, 29, 0.13) 1px, transparent 1px), linear-gradient(to bottom, rgba(17, 19, 29, 0.13) 1px, transparent 1px), radial-gradient(rgba(17, 19, 29, 0.24) 1.25px, transparent 1.25px)",
          backgroundSize: "64px 64px, 64px 64px, 64px 64px",
          backgroundPosition: "0 0, 0 0, -0.5px -0.5px",
          WebkitMaskImage:
            "radial-gradient(280px circle at var(--mx, -400px) var(--my, -400px), #000000 0%, transparent 72%)",
          maskImage:
            "radial-gradient(280px circle at var(--mx, -400px) var(--my, -400px), #000000 0%, transparent 72%)",
        }}
      />

      {/* 4. Ultra-Subtle Monochrome Cardstock Grain (128px tile for instant rasterization) */}
      <div
        className="absolute inset-0 opacity-[0.024]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='128' height='128'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='128' height='128' filter='url(%23n)'/%3E%3C/svg%3E\")",
          backgroundRepeat: "repeat",
          backgroundSize: "128px 128px",
        }}
      />
    </div>
  );
}
