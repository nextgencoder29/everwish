import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Gift, Heart, ListChecks, Lock, Settings, Share2, ShieldAlert, Sparkles, Star, TreePine, Unlock } from "lucide-react";
import { WishOpenerProvider } from "@/features/wishes/components/wish-opener";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { REVEAL_LABEL, countdownLabel, formatRevealDate } from "@/features/wishes/reveal";
import { Button, ButtonLink } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { publicEnv } from "@/lib/env";
import { getCatalog } from "../../catalog";
import { indexCatalog } from "../../engine/catalog-index";
import { wishOrnamentPoints } from "../../engine/geometry";
import { DEFAULT_GEOMETRY } from "../../engine/config";
import { getPublicTree, getTreeOrnaments, type PublicTree, type TreeOrnament } from "../../public-tree";
import { SEALED_FROM } from "../../public-wishes";
import type { CatalogIndex } from "../../engine/catalog-index";
import { editPath, leaveWishPath, settingsPath, treeImagePath, treePath, wishesPath } from "../../urls";
import { TreeCanvas } from "../tree/tree-canvas";
import { Motion, RefreshOnFocus, Rise } from "./client-bits";
import { ChristmasReveal } from "./christmas-reveal";
import { MusicPlayer } from "./music-player";
import { SectionBoundary } from "./section-boundary";
import { ShareControls } from "./share-controls";
import { TopFansSkeleton, WishBoardSkeleton } from "./skeletons";
import { TopFans } from "./top-fans";
import { TreeWishOrnaments, type HangingWish } from "./tree-wish-ornaments";
import { WishBoard } from "./wish-board";
import { WishCounter } from "./wish-counter";

/**
 * The public tree page. Everything is loaded for THIS tree from the database
 * (its saved configuration, its wishes, its fans) through public functions;
 * it works without signing in, and shows only public information.
 *
 * Interim layout built from the asset-pack sheet's components; it will be
 * rebuilt to match the public-tree screen design when it arrives.
 */
export async function PublicTreeView({ slug, basePath, page }: { slug: string; basePath: string; page: number }) {
  const [tree, catalog, ornaments] = await Promise.all([getPublicTree(slug), getCatalog(true), getTreeOrnaments(slug).catch(() => [])]);
  if (!tree) notFound();

  const index = indexCatalog(catalog);
  const hanging = hangWishes(tree, ornaments, index);
  const music = tree.config.musicTrackId ? catalog.music.find((m) => m.id === tree.config.musicTrackId) : undefined;
  const canonical = tree.username ? treePath(tree.username, tree.slug) : `/t/${tree.slug}`;
  const shareUrl = `${publicEnv.NEXT_PUBLIC_SITE_URL}${canonical}`;
  const { config } = tree;

  return (
    <Motion>
      <WishOpenerProvider treeId={tree.slug} ownerName={tree.ownerName} designs={catalog.wishDesigns} serverNow={tree.serverNow}>
      <RefreshOnFocus />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-start">
        {/* ── Tree column ────────────────────────────────────────────────── */}
        <div className="space-y-4 lg:sticky lg:top-5">
          <Rise>
            <header className="text-center" data-testid="tree-owner">
              <h1 className="sr-only" data-testid="tree-title">{tree.title}</h1>
              <p className="text-[15px] tracking-wide text-gold-300 uppercase">A wish tree for</p>
              <p className="text-[30px] leading-tight font-semibold text-snow" data-testid="owner-name">{tree.ownerName}</p>
              {tree.username ? <p className="text-[15px] text-fog">@{tree.username}</p> : null}
            </header>
          </Rise>

          <Rise delay={0.05}>
            <TreeCanvas
              config={config}
              catalog={index}
              title={tree.title}
              username={tree.username}
              size="full"
              wishLayer={hanging.length ? <TreeWishOrnaments wishes={hanging} forOwner={tree.viewerIsOwner} /> : undefined}
            />
          </Rise>

          <Rise delay={0.1} className="flex flex-col items-center gap-2">
            <WishCounter count={tree.wishCount} />
            <RevealStatus tree={tree} />
            <p className="sr-only" data-testid="tree-wish-count">
              {tree.wishCount} {tree.wishCount === 1 ? "wish" : "wishes"} · Page {Math.min(page, tree.totalPages)} of {tree.totalPages}
            </p>
          </Rise>

          {tree.isSuspended ? (
            <p role="status" className="flex items-start gap-2 rounded-xl border border-danger/40 bg-night-900/80 px-4 py-3 text-[15px] text-mist" data-testid="tree-suspended">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
              <span>
                Everwish has closed this tree, so visitors can&apos;t see it.
                {tree.viewerIsOwner ? " Your notifications say why." : null}
              </span>
            </p>
          ) : null}

          {tree.viewerIsOwner ? <ChristmasReveal wishes={hanging} isRevealDay={tree.isRevealDay} /> : null}

          <Rise delay={0.15} className="grid grid-cols-2 gap-3">
            {tree.viewerIsOwner ? (
              <ButtonLink href={wishesPath(tree.slug)} icon={<ListChecks className="size-5" />} data-testid="manage-wishes">
                Manage wishes
              </ButtonLink>
            ) : tree.isOpen && tree.username ? (
              <ButtonLink href={leaveWishPath(tree.username, tree.slug)} icon={<Gift className="size-5" />} data-testid="leave-wish">
                Leave a Wish
              </ButtonLink>
            ) : (
              <Button disabled icon={<Lock className="size-5" />} data-testid="leave-wish">
                Wishes closed
              </Button>
            )}
            <ButtonLink href="#share" variant="outline" icon={<Share2 className="size-5" />}>
              Share
            </ButtonLink>
          </Rise>

          {music ? (
            <Rise delay={0.2}>
              <MusicPlayer
                tracks={catalog.music}
                playlists={catalog.playlists}
                trackId={music.id}
                autoplay={tree.musicAutoplay}
                treeTitle={tree.title}
              />
            </Rise>
          ) : null}

          {tree.viewerIsOwner ? (
            <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-gold-muted/40 bg-night-900/80 p-4">
              <p className="w-full text-center text-sm text-gold-300" data-testid="owner-badge">This is your tree</p>
              <ButtonLink href={editPath(tree.slug)} className="h-10 px-5 text-[15px]" icon={<Sparkles className="size-4" />}>Customize</ButtonLink>
              <ButtonLink href={wishesPath(tree.slug)} variant="outline" className="h-10 px-5 text-[15px]" icon={<ListChecks className="size-4" />}>Wishes</ButtonLink>
              <ButtonLink href={settingsPath(tree.slug)} variant="outline" className="h-10 px-5 text-[15px]" icon={<Settings className="size-4" />} data-testid="tree-settings-link">Settings</ButtonLink>
              <ButtonLink href="/me" variant="outline" className="h-10 px-5 text-[15px]" icon={<TreePine className="size-4" />}>My Trees</ButtonLink>
            </div>
          ) : null}
        </div>

        {/* ── Wishes, sharing, fans ─────────────────────────────────────────── */}
        <div className="min-w-0 space-y-5">
          <Rise delay={0.1}>
            <Panel
              icon={<Star />}
              title="Received wishes"
              hint={tree.wishCount ? `Page ${Math.min(page, tree.totalPages)} of ${tree.totalPages}` : undefined}
            >
              <div id="wishes" className="scroll-mt-6">
                <SectionBoundary what="wishes">
                  <Suspense key={page} fallback={<WishBoardSkeleton />}>
                    <WishBoard tree={tree} page={page} basePath={basePath} index={index} />
                  </Suspense>
                </SectionBoundary>
              </div>
            </Panel>
          </Rise>

          <Rise delay={0.15}>
            <section id="share" className="scroll-mt-6">
              <Panel icon={<Share2 />} title="Share this tree">
                <ShareControls url={shareUrl} imagePath={tree.username ? treeImagePath(tree.username, tree.slug) : `${canonical}/image`} title={tree.title} ownerName={tree.ownerName} />
              </Panel>
            </section>
          </Rise>

          {tree.leaderboardVisibility === "public" || tree.viewerIsOwner ? (
            <Rise delay={0.2}>
              <Panel icon={<Heart />} title="Top Fans">
                <SectionBoundary what="top fans">
                  <Suspense fallback={<TopFansSkeleton />}>
                    <TopFans slug={tree.slug} visibility={tree.leaderboardVisibility} isOwner={tree.viewerIsOwner} />
                  </Suspense>
                </SectionBoundary>
              </Panel>
            </Rise>
          ) : null}
        </div>
      </div>

      {/* Test hook: the configuration this page rendered from */}
      <div
        hidden
        data-testid="tree-config"
        data-template={config.templateId}
        data-background={config.backgroundId}
        data-lights={String(config.lightsEnabled)}
        data-music={config.musicTrackId ?? ""}
        data-decorations={config.decorations.map((d) => d.decorationId).join(",")}
      />
      </WishOpenerProvider>
    </Motion>
  );
}

/** Received wishes as ornaments on the tree, placed clear of the owner's own decorations. */
function hangWishes(tree: PublicTree, ornaments: TreeOrnament[], index: CatalogIndex): HangingWish[] {
  const geometry = index.designs.get(tree.config.templateId)?.geometry ?? DEFAULT_GEOMETRY;
  const points = wishOrnamentPoints(geometry, ornaments.length, tree.config.decorations);
  return ornaments.map((o, i) => {
    const art = index.decorations.get(o.decorationId);
    const readable = o.isMine || (o.isUnlocked && (tree.viewerIsOwner || o.isPublic));
    return {
      id: o.id,
      x: points[i][0],
      y: points[i][1],
      image: art?.image ?? null,
      name: art?.name ?? "Ornament",
      from: o.isMine ? "you" : o.isUnlocked ? "a friend" : SEALED_FROM,
      readable,
      isUnlocked: o.isUnlocked,
      isMine: o.isMine,
      unlockAt: o.unlockAt,
    };
  });
}

/**
 * Where the tree's wishes stand, on the server's clock: sealed until Christmas
 * Day (with a countdown), opening today, or opened. Everyone sees the same rule.
 */
function RevealStatus({ tree }: { tree: PublicTree }) {
  const when = `${REVEAL_LABEL}, ${formatRevealDate(tree.nextRevealAt)}`;
  let content: React.ReactNode;
  let state: string;
  if (tree.isRevealDay) {
    state = "christmas";
    content = (
      <>
        <Gift className="size-3.5 text-gold-300" aria-hidden /> It&apos;s Christmas Day: the wishes are open!
      </>
    );
  } else if (tree.sealedCount > 0 || tree.openedCount === 0) {
    state = "sealed";
    content = (
      <>
        <Lock className="size-3.5 text-gold-300" aria-hidden /> Wishes stay sealed until {when} · {countdownLabel(tree.nextRevealAt, tree.serverNow)}
      </>
    );
  } else {
    state = "opened";
    content = (
      <>
        <Unlock className="size-3.5 text-gold-300" aria-hidden /> Wishes opened on Christmas Day. New ones open on {when}
      </>
    );
  }
  return (
    <p className="flex flex-wrap items-center justify-center gap-1.5 text-center text-[14px] text-mist" data-testid="reveal-status" data-state={state}>
      {content}
    </p>
  );
}

/** Top bar of the public page: the Everwish logo back to the home page. */
export function PublicTreeTopBar() {
  return (
    <div className="mb-5 flex items-center justify-between">
      <Link href="/" aria-label="Everwish home" className="relative block h-9 w-40">
        <Image src="/assets/brand/logo-horizontal.png" alt="Everwish" fill sizes="160px" className="object-contain object-left" priority />
      </Link>
      <div className="flex items-center gap-3">
        <Link href="/create" className="text-[15px] text-gold-300 underline-offset-4 hover:underline">
          Create your own tree
        </Link>
        <NotificationBell />
      </div>
    </div>
  );
}
