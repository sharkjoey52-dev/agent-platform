import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminClient, runTask, type Task } from "@/lib/scheduler";

export const maxDuration = 60;

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  // Row Level Security means only your own tasks can be found
  const { data: task } = await supabase
    .from("scheduled_tasks")
    .select("*")
    .eq("id", id)
    .single();

  if (!task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  const result = await runTask(adminClient(), task as Task);
  return NextResponse.json(result);
}
