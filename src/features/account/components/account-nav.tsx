import { BrandMark } from "@/components/brand/brand-mark";
import Link from "next/link";
import { Bell, Settings, Shield, TreePine } from "lucide-react";
import { cn } from "@/lib/cn";
import { NotificationBell } from "@/features/notifications/components/notification-bell";

const LINKS = [
  { href: "/me", key: "trees", label: "My trees", icon: <TreePine /> },
  { href: "/me/notifications", key: "notifications", label: "Notifications", icon: <Bell /> },
  { href: "/me/settings", key: "settings", label: "Settings", icon: <Settings /> },
] as const;

/**
 * Navigation of the signed-in account area, in the owner's template: the brand
 * and the bell on top, round tab pills on larger screens, and a bottom tab bar
 * on phones (icon over label, red when active).
 */
export function AccountNav({ current, isStaff = false }: { current: (typeof LINKS)[number]["key"]; isStaff?: boolean }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <Link href="/" aria-label="Everwish home">
          <BrandMark />
        </Link>
        <NotificationBell />
      </div>
      <nav aria-label="Your account" className="hidden flex-wrap gap-2 sm:flex">
        {LINKS.map((l) => (
          <Link
            key={l.key}
            href={l.href}
            aria-current={current === l.key ? "page" : undefined}
            className={cn(
              "inline-flex h-10 items-center gap-2 rounded-full px-4 text-[15px] font-medium transition [&_svg]:size-4",
              current === l.key
                ? "bg-gold-400 text-white shadow-gold-glow"
                : "border border-line bg-white text-mist hover:text-snow [&_svg]:text-gold-300",
            )}
          >
            {l.icon}
            {l.label}
          </Link>
        ))}
        {isStaff ? (
          <Link
            href="/admin"
            className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-white px-4 text-[15px] font-medium text-mist transition hover:text-snow [&_svg]:size-4 [&_svg]:text-gold-300"
            data-testid="admin-link"
          >
            <Shield /> Admin
          </Link>
        ) : null}
      </nav>
      <nav
        aria-label="Your account"
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-white/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur sm:hidden"
        style={{ gridTemplateColumns: `repeat(${LINKS.length + (isStaff ? 1 : 0)}, minmax(0, 1fr))` }}
      >
        {LINKS.map((l) => (
          <Link
            key={l.key}
            href={l.href}
            aria-current={current === l.key ? "page" : undefined}
            className={cn(
              "flex flex-col items-center gap-1 rounded-xl py-1.5 text-[12px] font-medium [&_svg]:size-6",
              current === l.key ? "text-gold-300" : "text-fog",
            )}
          >
            {l.icon}
            {l.label}
          </Link>
        ))}
        {isStaff ? (
          <Link href="/admin" className="flex flex-col items-center gap-1 rounded-xl py-1.5 text-[12px] font-medium text-fog [&_svg]:size-6">
            <Shield /> Admin
          </Link>
        ) : null}
      </nav>
    </div>
  );
}
