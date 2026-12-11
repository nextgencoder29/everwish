import type { NextRequest } from "next/server";
import { runJobRequest } from "@/features/notifications/job-request";

/** POST or GET /api/jobs/notifications/daily: the once-a-day digest batch (same secret check). */
const handle = (request: NextRequest) => runJobRequest(request, "daily");
export const GET = handle;
export const POST = handle;
