import Image from "next/image";
import Link from "next/link";
import { Bell, Settings, Shield, TreePine } from "lucide-react";
import { cn } from "@/lib/cn";
import { NotificationBell } from "@/features/notifications/components/notification-bell";

const LINKS = [
  { href: "/me", key: "trees", label: "My trees", icon: <TreePine /> },
  { href: "/me/notifications", key: "notifications", label: "Notifications", icon: <Bell /> },
  { href: "/me/settings", key: "settings", label: "Settings", icon: <Settings /> },
] as const;

/** Top bar of the signed-in account area: logo, sections, the bell (and Admin for staff). */
export function AccountNav({ current, isStaff = false }: { current: (typeof LINKS)[number]["key"]; isStaff?: boolean }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/" aria-label="Everwish home" className="relative block h-9 w-40">
          <Image src="/assets/brand/logo-horizontal.png" alt="Everwish" fill sizes="160px" className="object-contain object-left" priority />
        </Link>
        <NotificationBell />
      </div>
      <nav aria-label="Your account" className="flex flex-wrap gap-2">
        {LINKS.map((l) => (
          <Link
            key={l.key}
            href={l.href}
            aria-current={current === l.key ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-full border px-4 text-[15px] transition [&_svg]:size-4 [&_svg]:text-gold-300",
              current === l.key ? "border-gold-300 bg-night-850 text-snow" : "border-white/10 text-mist hover:border-gold-muted hover:text-snow",
            )}
          >
            {l.icon}
            {l.label}
          </Link>
        ))}
        {isStaff ? (
          <Link
            href="/admin"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-white/10 px-4 text-[15px] text-mist transition hover:border-gold-muted hover:text-snow [&_svg]:size-4 [&_svg]:text-gold-300"
            data-testid="admin-link"
          >
            <Shield /> Admin
          </Link>
        ) : null}
      </nav>
    </div>
  );
}
