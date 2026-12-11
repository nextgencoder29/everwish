import { EyeOff, Heart, UserRound } from "lucide-react";
import { cn } from "@/lib/cn";
import { getLeaderboard, type LeaderboardRow, type LeaderboardVisibility } from "../../public-tree";

const MEDAL = ["text-ink-on-gold bg-[linear-gradient(180deg,#ffdf94,#f3b24c)]", "text-night-950 bg-[#d9dde3]", "text-night-950 bg-[#d8a679]"];

const wishes = (n: number) => `${n} ${n === 1 ? "wish" : "wishes"}`;

/**
 * Top Fans: who left the most valid wishes on this tree. A valid wish is one
 * that is shown on the tree and has opened on Christmas Day, so the board fills
 * up on 25 December. Fans appear by the name they signed with (unless they chose
 * to stay off leaderboards); unsigned wishes add up in a single "Anonymous" row
 * if the owner allows it. Equal counts share a rank. The database applies every
 * rule, including who may see the board at all.
 */
export async function TopFans({ slug, visibility, isOwner }: { slug: string; visibility: LeaderboardVisibility; isOwner: boolean }) {
  const rows = await getLeaderboard(slug, 10);
  const note =
    isOwner && visibility !== "public" ? (
      <p className="mb-3 flex items-center gap-2 text-[14px] text-mist" data-testid="fans-visibility-note">
        <EyeOff className="size-4 text-gold-300" aria-hidden />
        {visibility === "owner" ? "Only you can see your Top Fans." : "Top Fans is hidden. Visitors don't see it."}
      </p>
    ) : null;

  if (!rows.length) {
    return (
      <>
        {note}
        <p data-testid="fans-empty" className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-[15px] text-mist">
          No fans yet. The board fills up when the wishes open on Christmas Day.
        </p>
      </>
    );
  }
  return (
    <>
      {note}
      <ol className="space-y-2" data-testid="top-fans">
        {rows.map((r) => (
          <FanRow key={r.kind === "fan" ? `${r.rank}-${r.displayName}` : "anonymous"} row={r} />
        ))}
      </ol>
    </>
  );
}

function FanRow({ row }: { row: LeaderboardRow }) {
  const anon = row.kind === "anonymous";
  return (
    <li
      className={cn("flex items-center gap-3 rounded-xl bg-night-850 px-3 py-2", row.isMe && "ring-1 ring-gold-muted")}
      data-testid={anon ? "fan-anonymous" : "fan-row"}
      data-me={row.isMe || undefined}
    >
      {anon ? (
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-mist" aria-hidden>
          <UserRound className="size-4" />
        </span>
      ) : (
        <span
          className={cn(
            "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold",
            MEDAL[row.rank - 1] ?? "border border-white/15 text-mist",
          )}
          aria-label={`Rank ${row.rank}`}
          data-testid="fan-rank"
        >
          {row.rank}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-[16px] text-snow" data-testid="fan-name">
        {anon ? "Anonymous" : row.displayName}
        {anon ? (
          <span className="ml-2 text-[13px] text-fog">
            {row.contributors} {row.contributors === 1 ? "fan" : "fans"}
          </span>
        ) : null}
        {row.isMe ? <span className="ml-2 text-[13px] text-gold-300">(you)</span> : null}
      </span>
      <span className="flex items-center gap-1 text-[14px] text-gold-300" data-testid="fan-count">
        <Heart className="size-3.5 fill-current" aria-hidden />
        {wishes(row.wishCount)}
      </span>
    </li>
  );
}
