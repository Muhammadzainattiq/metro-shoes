import { handleSchedule } from "@vercel/schedules";
import { runScheduledJobs } from "@/lib/services/jobs";

export const maxDuration = 60;

/** Runs the scheduled jobs on Vercel (see vercel.json). Elsewhere src/instrumentation.ts runs them every minute. */
export const POST = handleSchedule(async () => {
  await runScheduledJobs();
});
