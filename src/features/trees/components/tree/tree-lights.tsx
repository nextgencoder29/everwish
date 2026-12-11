import { LIGHT_STYLES } from "../../engine/config";
import type { LightStyle, Point } from "../../engine/types";

/** Fairy lights at the design's light points, in the chosen style. */
export function TreeLights({ points, style, testId = "tree-light" }: { points: Point[]; style: LightStyle; testId?: string }) {
  const colors = (LIGHT_STYLES.find((s) => s.id === style) ?? LIGHT_STYLES[0]).colors;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0" data-light-style={style}>
      {points.map(([x, y], i) => {
        const color = colors[i % colors.length];
        return (
          <span
            key={i}
            data-testid={testId}
            className="absolute size-[3.2%] -translate-x-1/2 -translate-y-1/2 animate-twinkle rounded-full"
            style={{
              left: `${x}%`,
              top: `${y}%`,
              background: color,
              boxShadow: `0 0 8px 3px ${color}cc`,
              animationDelay: `${(i * 0.37) % 2.4}s`,
            }}
          />
        );
      })}
    </div>
  );
}
