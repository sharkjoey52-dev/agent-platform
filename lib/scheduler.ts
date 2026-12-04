import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { decrypt } from "@/lib/crypto";
import { authHeaders, chatUrl, providerFormat } from "@/lib/providers";

export type Repeat = "once" | "hourly" | "daily" | "weekly";

export type Task = {
  id: string;
  user_id: string;
  agent_id: string;
  title: string;
  prompt: string;
  repeat: Repeat;
  next_run_at: string;
  active: boolean;
};

const HOUR = 60 * 60 * 1000;

// When a task should run next, or null for a one-off task
export function nextRunAfter(now: Date, repeat: string): Date | null {
  if (repeat === "hourly") return new Date(now.getTime() + HOUR);
  if (repeat === "daily") return new Date(now.getTime() + 24 * HOUR);
  if (repeat === "weekly") return new Date(now.getTime() + 7 * 24 * HOUR);
  return null;
}

// Uses the secret key, so this must only run on the server
export function adminClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );
}

// Runs one task and saves the result as a chat called "Scheduled: ..."
export async function runTask(
  admin: SupabaseClient,
  task: Task
): Promise<{ ok: boolean; error?: string }> {
  const now = new Date();
  const next = nextRunAfter(now, task.repeat);

  // Move the schedule on first, so a slow run can't start twice
  await admin
    .from("scheduled_tasks")
    .update({
      last_run_at: now.toISOString(),
      next_run_at: next ? next.toISOString() : task.next_run_at,
      active: next ? true : false,
    })
    .eq("id", task.id);

  const { data: convo } = await admin
    .from("conversations")
    .insert({
      user_id: task.user_id,
      agent_id: task.agent_id,
      title: `Scheduled: ${task.title}`.slice(0, 50),
    })
    .select("id")
    .single();

  if (!convo) {
    return { ok: false, error: "Could not create the chat" };
  }

  await admin.from("messages").insert({
    user_id: task.user_id,
    conversation_id: convo.id,
    role: "user",
    content: task.prompt,
  });

  async function fail(text: string) {
    await admin.from("messages").insert({
      user_id: task.user_id,
      conversation_id: convo!.id,
      role: "assistant",
      content: `Scheduled run failed: ${text}`,
    });
    return { ok: false, error: text };
  }

  const { data: agent } = await admin
    .from("agents")
    .select("system_prompt, provider, model, api_key_id, skill_ids")
    .eq("id", task.agent_id)
    .single();

  if (!agent || !agent.provider || !agent.model || !agent.api_key_id) {
    return fail("the agent has no key or model set");
  }

  const endpoint = chatUrl(agent.provider);
  const format = providerFormat(agent.provider);
  if (!endpoint || !format) {
    return fail(`${agent.provider} is not supported yet`);
  }

  const { data: keyRow } = await admin
    .from("api_keys")
    .select("encrypted_key")
    .eq("id", agent.api_key_id)
    .single();
  if (!keyRow) return fail("the saved key was not found");

  let apiKey: string;
  try {
    apiKey = decrypt(keyRow.encrypted_key);
  } catch {
    return fail("could not decrypt the saved key");
  }

  let systemPrompt: string = agent.system_prompt;
  const skillIds: string[] = agent.skill_ids ?? [];
  if (skillIds.length > 0) {
    const { data: skills } = await admin
      .from("skills")
      .select("name, instructions")
      .in("id", skillIds);
    if (skills && skills.length > 0) {
      systemPrompt +=
        "\n\nYou also have these skills. Follow them:\n\n" +
        skills
          .map((s) => `Skill - ${s.name}:\n${s.instructions}`)
          .join("\n\n");
    }
  }
  systemPrompt +=
    "\n\nThis is a scheduled task, so nobody is watching live. Give a complete, useful answer. You cannot run commands in a scheduled task.";

  const payload =
    format === "anthropic"
      ? {
          model: agent.model,
          max_tokens: 1024,
          system: systemPrompt,
          messages: [{ role: "user", content: task.prompt }],
        }
      : {
          model: agent.model,
          max_tokens: 1024,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: task.prompt },
          ],
        };

  let reply = "";
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(agent.provider, apiKey),
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);

    if (!res.ok) {
      const detail =
        json?.error?.message ?? json?.detail ?? json?.message ?? res.statusText;
      return fail(`model error (${res.status}): ${detail}`);
    }

    reply =
      format === "anthropic"
        ? (json?.content ?? [])
            .filter((b: { type?: string }) => b.type === "text")
            .map((b: { text?: string }) => b.text ?? "")
            .join("")
        : json?.choices?.[0]?.message?.content ?? "";
  } catch {
    return fail("could not reach the model provider");
  }

  if (!reply) return fail("the model returned an empty reply");

  const hadCommand = reply.includes("```run");
  let cleaned = reply.replace(/```run[ \t]*\n[\s\S]*?```/g, "").trim();
  if (hadCommand) {
    cleaned +=
      "\n\n(Scheduled tasks can't run commands. Ask in chat if you need one.)";
  }

  await admin.from("messages").insert({
    user_id: task.user_id,
    conversation_id: convo.id,
    role: "assistant",
    content: cleaned,
  });

  return { ok: true };
}
