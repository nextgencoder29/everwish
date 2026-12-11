import type { Metadata } from "next";
import { Suspense } from "react";
import { BellRing } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { requireRegisteredUser } from "@/features/auth/dal";
import { getStaffRole } from "@/features/auth/staff";
import { LoadingBlock } from "@/features/auth/components/loading";
import { AccountNav } from "@/features/account/components/account-nav";
import { PreferencesForm } from "@/features/notifications/components/preferences-form";
import { getPreferences } from "@/features/notifications/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

/** Account settings: notification preferences and leaderboard privacy. */
export default function SettingsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-5 pt-8 pb-28 sm:pb-8">
      <Suspense fallback={<LoadingBlock />}>
        <SettingsView />
      </Suspense>
    </main>
  );
}

async function SettingsView() {
  const user = await requireRegisteredUser("/me/settings");
  const [prefs, role, profile] = await Promise.all([
    getPreferences(),
    getStaffRole(),
    (await createClient()).from("profiles").select("show_on_leaderboards").eq("id", user.id).single(),
  ]);
  const { hasEmail, ...initial } = prefs;

  return (
    <>
      <AccountNav current="settings" isStaff={Boolean(role)} />
      <h1 className="text-[30px] leading-tight font-semibold text-snow">Settings</h1>
      <Panel icon={<BellRing />} title="Notifications">
        <PreferencesForm initial={initial} hasEmail={hasEmail} showOnLeaderboards={profile.data?.show_on_leaderboards ?? true} />
      </Panel>
    </>
  );
}
