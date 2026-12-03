function hue(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export default function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full text-[13px] font-semibold"
      style={{ width: size, height: size, background: `oklch(0.62 0.12 ${hue(name)})` }}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
