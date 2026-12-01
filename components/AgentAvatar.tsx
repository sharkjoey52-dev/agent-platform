export type AvatarStyle = "bot";
export type AvatarColor = "blue" | "orange" | "sky" | "green";

export const AVATAR_STYLES: { id: AvatarStyle; label: string }[] = [
  { id: "bot", label: "Bot" },
];

export const AVATAR_COLORS: { id: AvatarColor; label: string; hex: string }[] = [
  { id: "blue", label: "Blue", hex: "#2f5fd0" },
  { id: "orange", label: "Orange", hex: "#f26a2e" },
  { id: "sky", label: "Light blue", hex: "#3b9be0" },
  { id: "green", label: "Green", hex: "#3fa83a" },
];

// There is only one design now, so any saved shape shows as the bot
export function normStyle(_value?: string | null): AvatarStyle {
  return "bot";
}

export function normColor(value: string | null | undefined): AvatarColor {
  return value === "blue" ||
    value === "orange" ||
    value === "sky" ||
    value === "green"
    ? value
    : "orange";
}

const INK = "#1c1b1a";

function Sparkle({ x, y }: { x: number; y: number }) {
  return (
    <path
      d={`M${x - 3} ${y}H${x + 3}M${x} ${y - 3}V${y + 3}M${x - 2} ${y - 2}L${
        x + 2
      } ${y + 2}M${x - 2} ${y + 2}L${x + 2} ${y - 2}`}
      stroke="#4f86ff"
      strokeWidth="1.3"
      strokeLinecap="round"
      fill="none"
    />
  );
}

export default function AgentAvatar({
  color,
  size = 32,
  thinking = false,
  className = "",
}: {
  style?: AvatarStyle;
  color: AvatarColor;
  size?: number;
  thinking?: boolean;
  className?: string;
}) {
  const hex = AVATAR_COLORS.find((c) => c.id === color)?.hex ?? "#f26a2e";

  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* body */}
      <rect x="6" y="8" width="36" height="24" rx="3" fill={hex} />
      {/* arms */}
      <rect x="1" y="14" width="5" height="9" fill={hex} />
      <rect x="42" y="14" width="5" height="9" fill={hex} />
      {/* eyes */}
      <rect x="12" y="15" width="8" height="9" fill={INK} />
      <rect x="28" y="15" width="8" height="9" fill={INK} />
      {/* legs */}
      <rect x="10" y="32" width="4" height="9" fill={hex} />
      <rect x="18" y="32" width="4" height="9" fill={hex} />
      <rect x="26" y="32" width="4" height="9" fill={hex} />
      <rect x="34" y="32" width="4" height="9" fill={hex} />

      {/* thought bubble with sparkles, only while thinking */}
      {thinking && (
        <>
          <ellipse
            cx="38"
            cy="7"
            rx="9.5"
            ry="6"
            fill="#2f2e2c"
            stroke="#9b9a95"
            strokeWidth="1.2"
          />
          <g className="animate-pulse">
            <Sparkle x={34} y={7} />
            <Sparkle x={42} y={6} />
          </g>
        </>
      )}
    </svg>
  );
}
