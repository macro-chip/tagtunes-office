/* eslint-disable @next/next/no-img-element */
// Album art with a calm gradient fallback (derived from the title) when there's no cover.
function hue(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

type Props = { src?: string | null; seed?: string; className?: string };

export default function Art({ src, seed = "", className = "w-12 h-12 rounded-lg" }: Props) {
  if (src) return <img src={src} alt="" className={`${className} shrink-0 object-cover bg-raised`} />;
  const h = hue(seed);
  return (
    <div
      aria-hidden="true"
      className={`${className} shrink-0`}
      style={{ background: `linear-gradient(135deg, oklch(0.74 0.14 ${h}), oklch(0.42 0.16 ${(h + 60) % 360}))` }}
    />
  );
}
