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
      {/* 1. High-Contrast Diagonal Window Skylight Rays (Upper-Left & Center-Left, Fading Before Right Obsidian Card) */}
      <div
        data-testid="verba-skylight-stage"
        className="verba-skylight-stage pointer-events-none absolute inset-0 overflow-hidden"
      >
        {/* Whisper-soft cool-slate mullion trough 1 */}
        <div
          className="absolute -top-28 -left-24 h-[540px] w-[52px] origin-top-left"
          style={{ transform: "skewX(34deg)" }}
        >
          <div
            className="h-full w-full blur-[22px]"
            style={{
              background:
                "linear-gradient(122deg, var(--backdrop-trough-core) 0%, var(--backdrop-trough-mid) 46%, transparent 78%)",
            }}
          />
        </div>

        {/* Skylight Ray 1 */}
        <div
          className="absolute -top-24 -left-12 h-[540px] w-[142px] origin-top-left"
          style={{ transform: "skewX(34deg)" }}
        >
          <div
            data-testid="verba-skylight-beam"
            className="verba-skylight-beam h-full w-full blur-[22px]"
            style={{
              background:
                "linear-gradient(122deg, var(--backdrop-ray-core) 0%, var(--backdrop-ray-mid) 44%, transparent 82%)",
            }}
          />
        </div>

        {/* Whisper-soft cool-slate mullion trough 2 */}
        <div
          className="absolute -top-28 left-[58px] h-[540px] w-[48px] origin-top-left"
          style={{ transform: "skewX(34deg)" }}
        >
          <div
            className="h-full w-full blur-[22px]"
            style={{
              background:
                "linear-gradient(122deg, var(--backdrop-trough-core) 0%, var(--backdrop-trough-mid) 46%, transparent 78%)",
            }}
          />
        </div>

        {/* Skylight Ray 2 (Primary Center-Left Studio Shaft) */}
        <div
          className="absolute -top-24 left-[112px] h-[560px] w-[176px] origin-top-left"
          style={{ transform: "skewX(34deg)" }}
        >
          <div
            data-testid="verba-skylight-beam"
            className="verba-skylight-beam h-full w-full blur-[22px]"
            style={{
              animationDelay: "-4.5s",
              background:
                "linear-gradient(122deg, var(--backdrop-ray-core) 0%, var(--backdrop-ray-mid) 44%, transparent 82%)",
            }}
          />
        </div>

        {/* Whisper-soft cool-slate mullion trough 3 */}
        <div
          className="absolute -top-28 left-[256px] h-[480px] w-[44px] origin-top-left"
          style={{ transform: "skewX(34deg)" }}
        >
          <div
            className="h-full w-full blur-[22px]"
            style={{
              background:
                "linear-gradient(122deg, var(--backdrop-trough-core) 0%, var(--backdrop-trough-mid) 46%, transparent 78%)",
            }}
          />
        </div>

        {/* Skylight Ray 3 */}
        <div
          className="absolute -top-24 left-[300px] h-[440px] w-[132px] origin-top-left"
          style={{ transform: "skewX(34deg)" }}
        >
          <div
            data-testid="verba-skylight-beam"
            className="verba-skylight-beam h-full w-full blur-[22px]"
            style={{
              animationDelay: "-9s",
              background:
                "linear-gradient(122deg, var(--backdrop-ray-core) 0%, var(--backdrop-ray-mid) 44%, transparent 80%)",
            }}
          />
        </div>
      </div>

      {/* 2. Desktop Fine-Pointer Cursor Studio Spotlight (Pure Neutral White, Behind Content) */}
      <div
        data-testid="verba-cursor-daylight"
        className="verba-cursor-daylight pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(380px circle at var(--mx, -400px) var(--my, -400px), var(--backdrop-spotlight-core) 0%, var(--backdrop-spotlight-mid) 42%, transparent 72%)",
        }}
      />

      {/* 3. Visible 64x64 Architectural Drafting Grid + 192px Margin Registration Crosshairs */}
      <div className="verba-draft-vignette absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(to right, var(--backdrop-grid) 1px, transparent 1px), linear-gradient(to bottom, var(--backdrop-grid) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
          }}
        />
        <svg className="absolute inset-0 h-full w-full">
          <defs>
            <pattern
              id="verba-crosshairs"
              width="192"
              height="192"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M96 90.5v11M90.5 96h11"
                stroke="var(--backdrop-crosshair)"
                strokeWidth="1"
                fill="none"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#verba-crosshairs)" />
        </svg>
      </div>

      {/* 4. Sweeping Monochrome Vector Contours + 3 Bright Traveling Light Pulses */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="verba-contour-drift absolute inset-0 h-full w-full"
      >
        <g
          fill="none"
          stroke="var(--backdrop-contour)"
          strokeWidth="1.25"
          strokeLinecap="round"
        >
          <path d="M-120 210 C 180 60, 440 280, 680 90 S 1120 -40, 1520 120" />
          <path d="M-120 256 C 195 106, 455 326, 695 136 S 1135 6, 1535 166" />
          <path d="M-120 302 C 210 152, 470 372, 710 182 S 1150 52, 1550 212" />
        </g>
        <path
          data-testid="verba-contour-glint"
          className="verba-contour-glint"
          d="M-120 210 C 180 60, 440 280, 680 90 S 1120 -40, 1520 120"
          fill="none"
          stroke="var(--backdrop-glint)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="160 900"
          style={{ animationDuration: "11s" }}
        />
        <path
          data-testid="verba-contour-glint"
          className="verba-contour-glint"
          d="M-120 302 C 210 152, 470 372, 710 182 S 1150 52, 1550 212"
          fill="none"
          stroke="var(--backdrop-glint)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="160 900"
          style={{ animationDuration: "13.5s", animationDelay: "-5s" }}
        />
      </svg>

      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="verba-contour-drift-reverse absolute inset-0 h-full w-full"
      >
        <g
          fill="none"
          stroke="var(--backdrop-contour)"
          strokeWidth="1.25"
          strokeLinecap="round"
        >
          <path d="M 140 930 C 460 720, 860 800, 1140 590 S 1420 420, 1600 510" />
          <path d="M 185 975 C 500 768, 900 848, 1180 638 S 1460 468, 1640 558" />
          <path d="M 230 1020 C 540 816, 940 896, 1220 686 S 1500 516, 1680 606" />
        </g>
        <path
          data-testid="verba-contour-glint"
          className="verba-contour-glint"
          d="M 140 930 C 460 720, 860 800, 1140 590 S 1420 420, 1600 510"
          fill="none"
          stroke="var(--backdrop-glint)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="160 900"
          style={{ animationDuration: "12s", animationDelay: "-3s" }}
        />
      </svg>

      {/* 5. Desktop Fine-Pointer High-Clarity Cursor-Illuminated Monochrome Drafting Layer */}
      <div
        data-testid="verba-cursor-grid"
        className="verba-cursor-grid absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--backdrop-cursor-grid) 1px, transparent 1px), linear-gradient(to bottom, var(--backdrop-cursor-grid) 1px, transparent 1px), radial-gradient(var(--backdrop-cursor-dot) 1.5px, transparent 1.5px)",
          backgroundSize: "64px 64px, 64px 64px, 64px 64px",
          backgroundPosition: "0 0, 0 0, -0.5px -0.5px",
          WebkitMaskImage:
            "radial-gradient(260px circle at var(--mx, -400px) var(--my, -400px), #000000 0%, transparent 72%)",
          maskImage:
            "radial-gradient(260px circle at var(--mx, -400px) var(--my, -400px), #000000 0%, transparent 72%)",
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
