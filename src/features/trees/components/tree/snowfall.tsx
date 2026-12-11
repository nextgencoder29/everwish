// Deterministic flakes (no Math.random) so server and client render identically.
const FLAKES = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37.7) % 100,
  size: 2 + ((i * 7) % 4),
  duration: 7 + ((i * 13) % 8),
  delay: -((i * 1.9) % 12),
  opacity: 0.45 + ((i * 11) % 5) / 10,
}));

/** Gentle falling snow over the whole scene. */
export function Snowfall() {
  return (
    <div aria-hidden data-testid="snowfall" className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="absolute animate-snowfall rounded-full bg-white"
          style={{
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            opacity: f.opacity,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
          }}
        />
      ))}
    </div>
  );
}
