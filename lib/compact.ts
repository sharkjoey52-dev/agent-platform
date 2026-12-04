import type { createClient } from "@/lib/supabase/server";
import { authHeaders, chatUrl, providerFormat } from "@/lib/providers";

// How many of the newest messages stay word for word
export const KEEP_RECENT = 20;

// Summarising starts once a chat has this many messages
export const TRIGGER_AT = 40;

// How many new older messages must build up before the summary is updated
export const BATCH = 10;

type Supa = Awaited<ReturnType<typeof createClient>>;
type Row = { role: "user" | "assistant"; content: string };

async function askModel(
  provider: string,
  apiKey: string,
  model: string,
  system: string,
  prompt: string
): Promise<string> {
  const endpoint = chatUrl(provider);
  const format = providerFormat(provider);
  if (!endpoint || !format) return "";

  const payload =
    format === "anthropic"
      ? {
          model,
          max_tokens: 700,
          system,
          messages: [{ role: "user", content: prompt }],
        }
      : {
          model,
          max_tokens: 700,
          messages: [
            { role: "system", content: system },
            { role: "user", content: prompt },
          ],
        };

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(provider, apiKey),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return "";

    const json = await res.json().catch(() => null);
    if (format === "anthropic") {
      return (json?.content ?? [])
        .filter((b: { type?: string }) => b.type === "text")
        .map((b: { text?: string }) => b.text ?? "")
        .join("")
        .trim();
    }
    return (json?.choices?.[0]?.message?.content ?? "").trim();
  } catch {
    return "";
  }
}

// Returns the summary of older messages (if any) and the recent messages to send
export async function compactHistory(
  supabase: Supa,
  conversationId: string,
  provider: string,
  apiKey: string,
  model: string
): Promise<{ summary: string | null; recent: Row[] }> {
  const { data: convo } = await supabase
    .from("conversations")
    .select("summary, summarized_count")
    .eq("id", conversationId)
    .single();

  const { data: rows } = await supabase
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .in("role", ["user", "assistant"])
    .order("created_at", { ascending: true });

  const all = (rows ?? []) as Row[];
  const total = all.length;
  let summarized = Math.min(convo?.summarized_count ?? 0, total);
  let summary: string = convo?.summary ?? "";
  const cutoff = total - KEEP_RECENT;

  if (total >= TRIGGER_AT && cutoff - summarized >= BATCH) {
    const older = all.slice(summarized, cutoff);
    const transcript = older
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n\n")
      .slice(-30000);

    const system =
      "You write compact memory notes for a chat assistant. Keep names, numbers, decisions, preferences, unfinished tasks and key facts. Plain text, under 300 words.";
    const prompt =
      (summary ? `Existing notes:\n${summary}\n\n` : "") +
      `New messages to fold into the notes:\n\n${transcript}\n\nWrite the updated notes.`;

    const updated = await askModel(provider, apiKey, model, system, prompt);
    if (updated) {
      summary = updated;
      summarized = cutoff;
      await supabase
        .from("conversations")
        .update({ summary, summarized_count: cutoff })
        .eq("id", conversationId);
    }
  }

  return { summary: summary || null, recent: all.slice(summarized) };
}
