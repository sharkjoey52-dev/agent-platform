import { NextResponse } from "next/server";
import { adminClient, runTask, type Task } from "@/lib/scheduler";

// A model reply can take a while
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }

  const admin = adminClient();
  const { data: due } = await admin
    .from("scheduled_tasks")
    .select("*")
    .eq("active", true)
    .lte("next_run_at", new Date().toISOString())
    .order("next_run_at", { ascending: true })
    .limit(5);

  let ran = 0;
  for (const task of (due ?? []) as Task[]) {
    // Claim the task: only one run can move its time on, so it can't run twice
    const claimUntil = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { data: claimed } = await admin
      .from("scheduled_tasks")
      .update({ next_run_at: claimUntil })
      .eq("id", task.id)
      .eq("next_run_at", task.next_run_at)
      .select("id");

    if (!claimed || claimed.length === 0) continue;

    await runTask(admin, task);
    ran++;
  }

  return NextResponse.json({ ran });
}
