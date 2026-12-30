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
      {/* 1. Diagonal Gallery Skylight Shafts (Top-Left Only, Fading Before Right Obsidian Card) */}
      <div
        data-testid="verba-skylight-stage"
        className="verba-skylight-stage pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-24 -left-16 h-[520px] w-[150px] origin-top-left"
          style={{ transform: "skewX(34deg)" }}
        >
          <div
            data-testid="verba-skylight-beam"
            className="verba-skylight-beam h-full w-full blur-[36px]"
            style={{
              background:
                "linear-gradient(125deg, rgba(255, 255, 255, 0.82) 0%, rgba(255, 255, 255, 0.28) 45%, transparent 78%)",
            }}
          />
        </div>
        <div
          className="absolute -top-24 left-[112px] h-[500px] w-[168px] origin-top-left"
          style={{ transform: "skewX(34deg)" }}
        >
          <div
            data-testid="verba-skylight-beam"
            className="verba-skylight-beam h-full w-full blur-[36px]"
            style={{
              animationDelay: "-6s",
              background:
                "linear-gradient(125deg, rgba(255, 255, 255, 0.82) 0%, rgba(255, 255, 255, 0.28) 45%, transparent 78%)",
            }}
          />
        </div>
        <div
          className="absolute -top-24 left-[296px] h-[420px] w-[124px] origin-top-left"
          style={{ transform: "skewX(34deg)" }}
        >
          <div
            data-testid="verba-skylight-beam"
            className="verba-skylight-beam h-full w-full blur-[36px]"
            style={{
              animationDelay: "-12s",
              background:
                "linear-gradient(125deg, rgba(255, 255, 255, 0.82) 0%, rgba(255, 255, 255, 0.28) 45%, transparent 78%)",
            }}
          />
        </div>
      </div>

      {/* 2. Desktop Fine-Pointer Cursor Daylight Reflection (Pure Neutral White, Behind Content) */}
      <div
        data-testid="verba-cursor-daylight"
        className="verba-cursor-daylight pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(360px circle at var(--mx, -400px) var(--my, -400px), rgba(255, 255, 255, 0.58) 0%, rgba(255, 255, 255, 0.16) 42%, transparent 72%)",
        }}
      />

      {/* 3. Crisp 64x64 Architectural Drafting Grid + 256px Crosshair Registration Marks */}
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

      {/* 4. Sweeping Monochrome Vector Contours + Traveling Specular Light Glints */}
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
        <path
          data-testid="verba-contour-glint"
          className="verba-contour-glint"
          d="M-120 256 C 195 106, 455 326, 695 136 S 1135 6, 1535 166"
          fill="none"
          stroke="rgba(255, 255, 255, 0.92)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray="140 1200"
        />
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
        <path
          data-testid="verba-contour-glint"
          className="verba-contour-glint"
          d="M 380 940 C 640 760, 920 820, 1140 610 S 1420 430, 1600 520"
          fill="none"
          stroke="rgba(255, 255, 255, 0.92)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray="140 1200"
          style={{ animationDelay: "-7s" }}
        />
      </svg>

      {/* 5. Desktop Fine-Pointer Cursor-Illuminated Monochrome Drafting Layer */}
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
