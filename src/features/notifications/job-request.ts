import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { jobsEnv } from "@/lib/env.server";
import { runNotificationJob } from "./job";

/**
 * Scheduled job endpoint: GET or POST /api/jobs/notifications[?batch=daily]
 * with "Authorization: Bearer <JOBS_SECRET or CRON_SECRET>". Runs every few
 * minutes (instant emails, Christmas alerts) and once a day with ?batch=daily;
 * on Vercel the schedules in vercel.json call it with CRON_SECRET.
 * With neither secret configured, every call is refused.
 */
function authorized(request: NextRequest) {
  const { JOBS_SECRET, CRON_SECRET } = jobsEnv();
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7));
  return [JOBS_SECRET, CRON_SECRET].some((secret) => {
    if (!secret) return false;
    const expected = Buffer.from(secret);
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** Runs the job for `batch` (defaults to ?batch=daily → daily, otherwise instant) after checking the secret. */
export async function runJobRequest(request: NextRequest, forced?: "daily" | "instant") {
  if (!authorized(request)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const batch = forced ?? (request.nextUrl.searchParams.get("batch") === "daily" ? "daily" : "instant");
  try {
    return NextResponse.json(await runNotificationJob(batch), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("notification job failed", e);
    return NextResponse.json({ error: "JOB_FAILED" }, { status: 500 });
  }
}

