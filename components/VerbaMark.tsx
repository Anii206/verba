interface VerbaMarkProps {
  size?: number;
  className?: string;
}

/**
 * Geometric Verba monogram seal: Obsidian rounded square (#11131D)
 * with clean white proof brackets / V-mark and #F5A623 warm gold dot.
 */
export function VerbaMark({ size = 28, className = "" }: VerbaMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="28" height="28" rx="8" fill="#11131D" />
      <rect
        x="1"
        y="1"
        width="26"
        height="26"
        rx="7"
        strokeWidth="1"
        className="stroke-white/[0.12] dark:stroke-white/[0.16]"
      />
      {/* Left proof bracket */}
      <path
        d="M10.5 7.5H7.75C7.06 7.5 6.5 8.06 6.5 8.75V19.25C6.5 19.94 7.06 20.5 7.75 20.5H10.5"
        stroke="#9CA3AF"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Right proof bracket */}
      <path
        d="M17.5 7.5H20.25C20.94 7.5 21.5 8.06 21.5 8.75V19.25C21.5 19.94 20.94 20.5 20.25 20.5H17.5"
        stroke="#9CA3AF"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Central V / verified proof stroke */}
      <path
        d="M10.6 11.4L14 17.4L17.6 10.6"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="14" cy="8.5" r="1.5" fill="#F5A623" />
    </svg>
  );
}
