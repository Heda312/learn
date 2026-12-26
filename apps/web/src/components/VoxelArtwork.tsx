/**
 * Custom isometric voxel SVG illustrations inspired by Ops Panel's
 * Warm Tactile Voxel aesthetic (server cube on green platform).
 * Uses theme-aware CSS custom properties so shading works in Light & Dark modes.
 */

export function VoxelWorkbenchHero({ className = "h-20 w-20" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 116"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Ground drop shadow */}
      <ellipse
        cx="60"
        cy="104"
        rx="40"
        ry="9"
        fill="var(--shadow-voxel)"
        opacity="0.45"
      />

      {/* Isometric green base platform */}
      <polygon
        points="60,64 104,84 60,104 16,84"
        fill="#69E0A3"
        stroke="#2B8A4E"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <polygon
        points="16,84 60,104 60,111 16,91"
        fill="#43B869"
        stroke="#2B8A4E"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <polygon
        points="104,84 60,104 60,111 104,91"
        fill="#2B8A4E"
        stroke="#2B8A4E"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Main isometric workbench / server cube */}
      {/* Top face */}
      <polygon
        points="60,12 94,28 60,44 26,28"
        fill="#FFFDF9"
        stroke="#4A3728"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Left face */}
      <polygon
        points="26,28 60,44 60,84 26,68"
        fill="#F4EFE6"
        stroke="#4A3728"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Right face */}
      <polygon
        points="94,28 60,44 60,84 94,68"
        fill="#E5DCCB"
        stroke="#4A3728"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Top recessed terminal lid */}
      <polygon
        points="60,19 81,29 60,39 39,29"
        fill="#2C2119"
        stroke="#4A3728"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Glowing code chevron on top screen */}
      <path
        d="M52 28.5L57.5 31L52 33.5"
        stroke="#69E0A3"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="61"
        y1="32.2"
        x2="68"
        y2="29"
        stroke="#4D8BF5"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Front-left modular rack bays */}
      <polygon
        points="33,40 53,49.5 53,56.5 33,47"
        fill="#2C2119"
        stroke="#4A3728"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="38" cy="46.2" r="1.9" fill="#43B869" />
      <circle cx="43.5" cy="48.8" r="1.9" fill="#F5A623" />
      <circle cx="49" cy="51.4" r="1.9" fill="#4D8BF5" />

      <polygon
        points="33,54 53,63.5 53,70.5 33,61"
        fill="#2C2119"
        stroke="#4A3728"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <line
        x1="37"
        y1="59.2"
        x2="49"
        y2="65"
        stroke="#69E0A3"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Right-face vent slots */}
      <line
        x1="68"
        y1="49"
        x2="86"
        y2="40.5"
        stroke="#7A6756"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <line
        x1="68"
        y1="56.5"
        x2="86"
        y2="48"
        stroke="#7A6756"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <line
        x1="68"
        y1="64"
        x2="86"
        y2="55.5"
        stroke="#7A6756"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Coral indicator dot */}
      <circle cx="84" cy="65" r="2.6" fill="#F26A4B" stroke="#4A3728" strokeWidth="1.2" />
    </svg>
  );
}

export function VoxelNodeCluster({ className = "h-16 w-16" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Back cube (blue) */}
      <polygon
        points="62,14 82,23 62,32 42,23"
        fill="#8BB8FF"
        stroke="#255FC4"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <polygon
        points="42,23 62,32 62,54 42,45"
        fill="#4D8BF5"
        stroke="#255FC4"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <polygon
        points="82,23 62,32 62,54 82,45"
        fill="#316FD6"
        stroke="#255FC4"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* Left cube (amber) */}
      <polygon
        points="32,34 52,43 32,52 12,43"
        fill="#FFD17A"
        stroke="#9E6408"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <polygon
        points="12,43 32,52 32,74 12,65"
        fill="#F5A623"
        stroke="#9E6408"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <polygon
        points="52,43 32,52 32,74 52,65"
        fill="#C98311"
        stroke="#9E6408"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* Front cube (voxel green) */}
      <polygon
        points="56,48 76,57 56,66 36,57"
        fill="#69E0A3"
        stroke="#2B8A4E"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <polygon
        points="36,57 56,66 56,86 36,77"
        fill="#43B869"
        stroke="#2B8A4E"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <polygon
        points="76,57 56,66 56,86 76,77"
        fill="#2B8A4E"
        stroke="#2B8A4E"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
