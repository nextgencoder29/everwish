import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { publicEnv } from "@/lib/env";
import type { Database } from "@/types/database";
import { timeoutFetch } from "./timeout-fetch";

/**
 * Request-scoped server client for Server Components, Server Actions and Route
 * Handlers. It acts AS THE SIGNED-IN USER, so Row Level Security always applies.
 */
export async function createClient() {
  const cookieStore = await cookies();
  // The auth client reads the clock (token expiry). Tell Next.js this is request-time
  // work so it is never baked into a prerendered shell.
  await io();

  return createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      global: { fetch: timeoutFetch() },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component, where cookies are read-only.
            // Safe to ignore: proxy.ts refreshes the session on every request.
          }
        },
      },
    },
  );
}
