import Image from "next/image";
import Link from "next/link";
import { Comfortaa, Unbounded } from "next/font/google";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { TreeLights } from "@/features/trees/components/tree/tree-lights";
import type { Point } from "@/features/trees/engine/types";
import { FestiveTone } from "./form-parts";

/*
 * The sign-in look from the owner's reference: a crimson night with large soft
 * snowflakes, a wide uppercase cream headline, a lede with one ember word, gold
 * line-art ornaments, a pine-teal pill button with gilt text, and the hero art
 * (an Everwish tree) on the right. Used by every page in app/(auth).
 */

const display = Unbounded({ subsets: ["latin"], weight: ["700", "800"], display: "swap" });
const body = Comfortaa({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });

type Active = "sign-in" | "sign-up";

export function AuthHero({
  title,
  lede,
  active,
  children,
}: {
  title: string;
  lede?: ReactNode;
  active?: Active;
  children: ReactNode;
}) {
  return (
    <div className={cn(body.className, "relative isolate flex min-h-dvh flex-1 flex-col overflow-hidden text-cream")}>
      <Backdrop />

      <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-6 px-5 pt-5 sm:px-8">
        <Link href="/" aria-label="Everwish home" className="shrink-0">
          <Image src="/assets/brand/logo-horizontal.png" alt="Everwish" width={269} height={57} className="h-8 w-auto sm:h-10" priority />
        </Link>
        <nav aria-label="Account" className="hidden items-center gap-10 text-lg font-semibold md:flex">
          <NavLink href="/" current={false}>Home</NavLink>
          <NavLink href="/sign-in" current={active === "sign-in"}>Sign in</NavLink>
          <NavLink href="/sign-up" current={active === "sign-up"}>Create account</NavLink>
        </nav>
        <Link
          href="/create"
          className="rounded-2xl bg-pine px-5 py-2.5 text-base font-bold text-gilt shadow-[0_8px_24px_rgb(0_0_0/0.3)] transition hover:bg-pine-light"
        >
          Make a tree
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-10 px-5 pt-10 pb-14 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-6 lg:pt-8">
        <section className="relative z-10 max-w-2xl">
          <h1
            className={cn(
              display.className,
              "text-[clamp(2rem,3.7vw,3.5rem)] leading-[1.14] font-extrabold tracking-[0.04em] text-cream uppercase drop-shadow-[0_4px_18px_rgb(0_0_0/0.25)]",
            )}
          >
            {title}
          </h1>
          {lede ? <div className="mt-6 max-w-xl text-lg leading-relaxed text-cream/85">{lede}</div> : null}

          <div className="relative mt-9 max-w-md">
            <GoldOrnament className="pointer-events-none absolute top-1 -left-24 hidden w-20 -rotate-12 xl:block" />
            <FestiveTone>
              <div className="relative flex flex-col gap-5">{children}</div>
            </FestiveTone>
          </div>
        </section>

        <HeroTree />
      </main>
    </div>
  );
}

/** One word of the lede in the reference's ember orange. */
export function Highlight({ children }: { children: ReactNode }) {
  return <span className="text-ember">{children}</span>;
}

/** The "or" between Google and the email form, in the festive look. */
export function OrDivider() {
  return (
    <div className="flex items-center gap-4 text-xs font-bold tracking-[0.3em] text-cream/60 uppercase" aria-hidden>
      <span className="h-px flex-1 bg-cream/20" />
      or
      <span className="h-px flex-1 bg-cream/20" />
    </div>
  );
}

function NavLink({ href, current, children }: { href: string; current: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "underline-offset-[6px] transition hover:text-ember",
        current ? "text-ember underline decoration-2" : "text-cream",
      )}
    >
      {children}
    </Link>
  );
}

/*
 * The Classic Pine dressed as a Christmas tree: gold star, baubles and twinkling
 * multicolour lights, placed on the design's own geometry (slots, lights and
 * topper from migration 0021) so everything sits on the branches.
 */
const CLASSIC_PINE = {
  aspect: 0.807,
  topper: [50.1, 5.6] as Point,
  lights: [
    [40.3, 19.9], [53.3, 19.9], [38.1, 31.3], [51.9, 31.3], [65.6, 31.3], [26.6, 42.7], [40.1, 42.7], [53.7, 42.7],
    [67.2, 42.7], [26.2, 54.1], [39.1, 54.1], [52.1, 54.1], [65.0, 54.1], [77.9, 54.1], [15.6, 65.5], [28.0, 65.5],
    [40.5, 65.5], [52.9, 65.5], [65.3, 65.5], [77.8, 65.5], [17.0, 76.9], [28.7, 76.9], [40.3, 76.9], [52.0, 76.9],
    [63.6, 76.9], [75.2, 76.9], [86.9, 76.9], [16.8, 88.3], [25.7, 88.3], [34.6, 88.3], [43.5, 88.3], [52.4, 88.3],
    [61.3, 88.3], [70.2, 88.3], [79.1, 88.3],
  ] as Point[],
};

/** [x, y, ornament, size as % of the tree's width] */
const BAUBLES: Array<[number, number, string, number]> = [
  [49.1, 27.3, "bauble-gold", 9],
  [23.9, 43.6, "bauble-blue", 9],
  [75.5, 43.6, "bell", 10],
  [44.5, 47.5, "bauble-candy-swirl", 8],
  [17.1, 59.3, "bauble-silver", 9],
  [49.3, 59.3, "bauble-red", 10],
  [81.5, 59.3, "bauble-gold", 9],
  [33.5, 66.5, "gift-white", 9],
  [66.5, 67.5, "bauble-rose-gold", 9],
  [14.5, 74, "bauble-amber", 9],
  [49.3, 73.4, "bauble-frosted", 10],
  [85, 74, "bauble-blue", 9],
  [30.5, 84, "bauble-gold", 10],
  [57.5, 85.5, "gift-red", 11],
  [78.5, 85, "bauble-silver", 9],
];

function HeroTree() {
  return (
    <div aria-hidden className="relative hidden h-[min(80vh,46rem)] items-end justify-center lg:flex">
      {/* warm halo behind the tree */}
      <div className="absolute inset-x-[8%] top-[12%] bottom-[10%] rounded-full bg-[radial-gradient(closest-side,rgb(255_196_120/0.32),rgb(255_150_90/0.12)_55%,transparent)] blur-2xl" />
      <div className="relative h-[94%]" style={{ aspectRatio: CLASSIC_PINE.aspect }} data-testid="hero-tree">
        <Image
          src="/assets/tree-designs/classic-pine.png"
          alt=""
          fill
          priority
          sizes="(min-width: 1280px) 560px, 44vw"
          className="object-contain drop-shadow-[0_0_26px_rgb(248_183_78/0.35)]"
        />
        <TreeLights points={CLASSIC_PINE.lights} style="multicolor" />
        {BAUBLES.map(([x, y, ornament, size], i) => (
          <span key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%`, width: `${size}%`, aspectRatio: 1 }}>
            <Image src={`/assets/ornaments/${ornament}.png`} alt="" fill sizes="64px" className="object-contain drop-shadow-[0_4px_6px_rgb(0_0_0/0.35)]" />
          </span>
        ))}
        <span
          className="absolute w-[20%] -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0_18px_rgb(254_208_114/0.85)]"
          style={{ left: `${CLASSIC_PINE.topper[0]}%`, top: `${CLASSIC_PINE.topper[1]}%`, aspectRatio: 1 }}
        >
          <Image src="/assets/ornaments/star-gold.png" alt="" fill sizes="120px" className="object-contain" />
        </span>
      </div>
      <GoldOrnament className="absolute top-0 right-0 w-40 rotate-12" />
      {[
        ["10%", "30%", "0s"],
        ["86%", "38%", "0.8s"],
        ["16%", "64%", "1.6s"],
        ["92%", "70%", "0.4s"],
      ].map(([left, top, delay]) => (
        <span
          key={left + top}
          className="absolute size-2 animate-twinkle rounded-full bg-gilt shadow-[0_0_12px_4px_rgb(233_183_102/0.6)]"
          style={{ left, top, animationDelay: delay }}
        />
      ))}
    </div>
  );
}

/** Crimson gradient with large, soft snowflakes, as in the reference. */
function Backdrop() {
  const flakes: Array<[string, string, number, number]> = [
    ["-6%", "4%", 360, 8],
    ["28%", "-8%", 300, -10],
    ["56%", "26%", 420, 14],
    ["-4%", "58%", 300, 22],
    ["30%", "66%", 380, -6],
    ["78%", "-6%", 280, 30],
    ["74%", "64%", 340, 4],
  ];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(120%_90%_at_30%_15%,var(--color-crimson-700),var(--color-crimson-800)_45%,var(--color-crimson-950))]">
      {flakes.map(([left, top, size, rotate]) => (
        <Snowflake key={left + top} className="absolute text-white opacity-[0.07]" style={{ left, top, width: size, rotate: `${rotate}deg` }} />
      ))}
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/35 to-transparent" />
    </div>
  );
}

function Snowflake({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const arm = "M50 50V6 M50 22 38 10 M50 22 62 10 M50 34 40 26 M50 34 60 26";
  return (
    <svg viewBox="0 0 100 100" className={className} style={style} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <path key={deg} d={arm} transform={`rotate(${deg} 50 50)`} />
      ))}
    </svg>
  );
}

/** Gold line-art sparkle stars with berries, after the reference's ornaments. */
function GoldOrnament({ className }: { className?: string }) {
  const star = "M50 4 Q56 44 96 50 Q56 56 50 96 Q44 56 4 50 Q44 44 50 4Z";
  return (
    <svg aria-hidden viewBox="0 0 160 130" className={cn("text-gilt-line", className)} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round">
      <path d={star} transform="translate(8 20) scale(0.9) rotate(-14 50 50)" />
      <path d={star} transform="translate(86 4) scale(0.62) rotate(18 50 50)" />
      <circle cx="104" cy="92" r="11" />
      <circle cx="134" cy="72" r="7" />
      <circle cx="30" cy="10" r="6" />
    </svg>
  );
}
