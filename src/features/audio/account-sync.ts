"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/types/database";
import { adoptSavedPreferences, setPreferencesSaver } from "./preferences";

/**
 * Signed-in (registered) listeners: loads the music settings saved on their
 * account and saves changes back, so they follow them to other devices. Row
 * Level Security limits both to the listener's own profile, and the database
 * validates the value. Guests keep settings in this browser only.
 */
export function useAccountMusicPreferences() {
  useEffect(() => {
    let cancelled = false;
    const db = createClient();
    (async () => {
      const { data } = await db.auth.getSession();
      const user = data.session?.user;
      if (!user || user.is_anonymous || cancelled) return;
      const { data: row } = await db.from("profiles").select("music_preferences").eq("id", user.id).maybeSingle();
      if (cancelled) return;
      if (row) adoptSavedPreferences(row.music_preferences);
      setPreferencesSaver((p) => {
        void db.from("profiles").update({ music_preferences: p as unknown as { [key: string]: Json } }).eq("id", user.id).then(() => undefined);
      });
    })();
    return () => {
      cancelled = true;
      setPreferencesSaver(null);
    };
  }, []);
}
