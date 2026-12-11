import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Activity, Flag, Gauge, ScrollText, ShieldAlert, Star, TreePine, Users } from "lucide-react";
import { cn } from "@/lib/cn";
import { requireStaff, type StaffRole } from "@/features/auth/staff";
import { LoadingBlock } from "@/features/auth/components/loading";
import { NotificationBell } from "@/features/notifications/components/notification-bell";

export type AdminSection = "overview" | "users" | "trees" | "wishes" | "reports" | "spam" | "audit";

const SECTIONS: Array<{ key: AdminSection; href: string; label: string; icon: ReactNode; min: StaffRole }> = [
  { key: "overview", href: "/admin", label: "Overview", icon: <Gauge />, min: "moderator" },
  { key: "reports", href: "/admin/reports", label: "Reports", icon: <Flag />, min: "moderator" },
  { key: "wishes", href: "/admin/wishes", label: "Wishes", icon: <Star />, min: "moderator" },
  { key: "spam", href: "/admin/spam", label: "Spam", icon: <ShieldAlert />, min: "moderator" },
  { key: "users", href: "/admin/users", label: "Users", icon: <Users />, min: "admin" },
  { key: "trees", href: "/admin/trees", label: "Trees", icon: <TreePine />, min: "admin" },
  { key: "audit", href: "/admin/audit", label: "Audit log", icon: <ScrollText />, min: "moderator" },
];

/**
 * Every admin page: checks the staff role (moderator or admin, per section),
 * then renders the admin navigation and the page. Sections a moderator may not
 * use are not shown to them, and answer 404 if opened directly.
 */
export function AdminShell({
  section,
  min = "moderator",
  children,
}: {
  section: AdminSection;
  min?: StaffRole;
  children: (ctx: { role: StaffRole; userId: string }) => Promise<ReactNode>;
}) {
  const path = SECTIONS.find((s) => s.key === section)!.href;
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
      <Suspense fallback={<LoadingBlock />}>
        <Guarded section={section} min={min} path={path}>
          {children}
        </Guarded>
      </Suspense>
    </main>
  );
}

async function Guarded({
  section,
  min,
  path,
  children,
}: {
  section: AdminSection;
  min: StaffRole;
  path: string;
  children: (ctx: { role: StaffRole; userId: string }) => Promise<ReactNode>;
}) {
  const { role, user } = await requireStaff(min, path);
  const content = await children({ role, userId: user.id });
  return (
    <div className="space-y-6" data-testid="admin" data-role={role}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/" aria-label="Everwish home" className="relative block h-9 w-36">
            <Image src="/assets/brand/logo-horizontal.png" alt="Everwish" fill sizes="144px" className="object-contain object-left" priority />
          </Link>
          <span className="flex items-center gap-1.5 rounded-full border border-gold-muted px-3 py-1 text-[13px] text-gold-100">
            <Activity className="size-3.5" aria-hidden /> {role === "admin" ? "Admin" : "Moderator"}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/me" className="text-[15px] text-mist hover:text-snow">
            My account
          </Link>
          <NotificationBell />
        </div>
      </div>
      <nav aria-label="Admin" className="flex flex-wrap gap-2">
        {SECTIONS.filter((s) => s.min === "moderator" || role === "admin").map((s) => (
          <Link
            key={s.key}
            href={s.href}
            aria-current={s.key === section ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-full border px-4 text-[15px] transition [&_svg]:size-4 [&_svg]:text-gold-300",
              s.key === section ? "border-gold-300 bg-night-850 text-snow" : "border-white/10 text-mist hover:border-gold-muted hover:text-snow",
            )}
            data-testid={`admin-nav-${s.key}`}
          >
            {s.icon}
            {s.label}
          </Link>
        ))}
      </nav>
      {content}
    </div>
  );
}
