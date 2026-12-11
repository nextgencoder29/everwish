import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, ArrowUpRight, Gift, Share2, TreePine } from "lucide-react";
import { BrandMark } from "@/components/brand/brand-mark";
import { ButtonLink } from "@/components/ui/button";
import { getSessionUser } from "@/features/auth/dal";

/*
 * Landing page in the owner's red-and-cream template (the advent-calendar
 * "24 doors. 1 free every day." screen): a big red card holding the hero art,
 * mono capital captions, a bold headline, the red call to action, numbered
 * day-tiles for how it works and a red countdown.
 */
export default function HomePage() {
  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-5 pt-6 pb-14 lg:grid-cols-[1fr_1.05fr] lg:gap-16 lg:pt-10">
      <header className="flex items-center justify-between lg:col-span-2">
        <BrandMark />
        <p className="eyebrow hidden text-fog sm:block">Wish trees · Christmas</p>
      </header>

      <HeroCard />

      <section className="space-y-7 text-center lg:text-left">
        <p className="eyebrow text-fog">Hang a wish · open it on Christmas</p>
        <h1 className="text-[clamp(2.4rem,5vw,3.6rem)] leading-[1.04] font-bold tracking-tight text-snow">
          One tree.
          <br />
          Every wish.
        </h1>
        <p className="mx-auto max-w-md text-lg leading-relaxed text-mist lg:mx-0">
          Make your wish tree, share the link, and the people you love hang wishes on it. They stay sealed until Christmas morning.
        </p>

        <Suspense fallback={<div className="h-[7.5rem]" />}>
          <HomeActions />
        </Suspense>

        <ol className="grid grid-cols-3 gap-3 pt-2">
          {[
            { n: 1, icon: <TreePine />, label: "Make your tree" },
            { n: 2, icon: <Share2 />, label: "Share the link" },
            { n: 3, icon: <Gift />, label: "Open on the 25th" },
          ].map((s) => (
            <li key={s.n} className="flex flex-col items-center gap-2 rounded-[22px] border border-line/70 bg-white px-2 py-4 shadow-card">
              <span className="text-2xl font-semibold text-snow">{s.n}</span>
              <span className="text-gold-300 [&_svg]:size-5">{s.icon}</span>
              <span className="text-[13px] leading-tight font-medium text-mist">{s.label}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}

function HeroCard() {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <Link
        href="/create"
        aria-label="Create your tree"
        data-testid="hero-create"
        className="group relative block aspect-[4/5] overflow-hidden rounded-[36px] bg-[radial-gradient(120%_90%_at_30%_10%,#e0353f,#c8202c_45%,#9e1621)] shadow-[0_30px_60px_-20px_rgb(158_22_33/0.55)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_38px_70px_-20px_rgb(158_22_33/0.6)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-300/40 active:translate-y-0 active:scale-[0.99]"
      >
        <p className="eyebrow absolute top-6 left-7 text-white/70">Dec 25</p>
        <span aria-hidden className="absolute top-1/2 right-7 size-3 rounded-full bg-[#f2c55c] shadow-[0_0_12px_rgb(242_197_92/0.8)]" />
        <div className="absolute inset-x-[12%] top-[12%] bottom-[8%]">
          <Image
            src="/assets/tree-designs/classic-pine-clean.png"
            alt=""
            fill
            priority
            sizes="(min-width: 1024px) 420px, 80vw"
            className="object-contain object-bottom drop-shadow-[0_20px_30px_rgb(0_0_0/0.35)] transition duration-500 group-hover:scale-[1.03]"
          />
        </div>
      </Link>
      <p className="mt-5 text-center text-[17px] font-medium text-mist">Every wish makes this tree more magical ✨</p>
    </div>
  );
}

async function HomeActions() {
  const user = await getSessionUser();
  const days = daysToChristmas(new Date());
  const countdown = (
    <p className="eyebrow text-fog">
      {days === 0 ? (
        <span className="text-gold-300">It&apos;s Christmas Day: wishes are open</span>
      ) : (
        <>
          Christmas in <span className="font-medium text-gold-300 tabular-nums">{days} {days === 1 ? "day" : "days"}</span>
        </>
      )}
    </p>
  );

  if (user && !user.isGuest) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap justify-center gap-3 lg:justify-start">
          <ButtonLink href="/create" icon={<TreePine className="size-5" />} className="h-14 px-8 text-[17px]">
            Create Tree
          </ButtonLink>
          <ButtonLink href="/me" variant="outline" className="h-14 px-7 text-[17px]">
            My Trees
          </ButtonLink>
        </div>
        {countdown}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <ButtonLink href="/sign-up" className="h-14 w-full max-w-sm px-8 text-[17px] sm:w-auto">
        Create your tree <ArrowRight className="size-5" aria-hidden />
      </ButtonLink>
      <p className="eyebrow text-fog">Free · no install · share by link</p>
      <Link
        href="/sign-in"
        className="mx-auto flex max-w-sm items-center gap-3 rounded-[22px] border border-line/70 bg-white p-3 pr-4 text-left shadow-card transition hover:border-gold-muted lg:mx-0"
      >
        <span className="grid size-9 place-items-center rounded-xl bg-blush text-gold-300">
          <TreePine className="size-5" aria-hidden />
        </span>
        <span className="flex-1 text-[15px] font-medium text-snow">Already have a tree? Sign in</span>
        <ArrowUpRight className="size-5 text-fog" aria-hidden />
      </Link>
      {countdown}
    </div>
  );
}

/** Whole days until the next Christmas Day (0 on the day itself). */
function daysToChristmas(now: Date) {
  const year = now.getMonth() === 11 && now.getDate() > 25 ? now.getFullYear() + 1 : now.getFullYear();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((Date.UTC(year, 11, 25) - today) / 86_400_000);
}
