import type { NextRequest } from "next/server";
import { runJobRequest } from "@/features/notifications/job-request";

/** POST or GET /api/jobs/notifications[?batch=daily]: see runJobRequest. */
const handle = (request: NextRequest) => runJobRequest(request);
export const GET = handle;
export const POST = handle;
