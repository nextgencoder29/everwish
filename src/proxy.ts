import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Every page except static files, images, audio and Next internals.
    "/((?!_next/static|_next/image|favicon.ico|assets/|audio/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|mp3|ogg)$).*)",
  ],
};
