import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { decrypt } from "@/lib/crypto";
import { authHeaders, chatUrl, providerFormat } from "@/lib/providers";
import { imageMimeFor, supportsImages } from "@/lib/vision";
import { compactHistory } from "@/lib/compact";

const MAX_FILE_CHARS = 60000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_COMMANDS_PER_REPLY = 3;

// Matches a block the agent writes to ask for a command
const RUN_BLOCK = /```run[ \t]*\n([\s\S]*?)```/g;

const COMPUTER_NOTE = [
  "",
  "You have a computer you can use for this chat: Linux, with Python and basic shell commands, and a home folder at /home/user.",
  "To run a command, reply with a block that starts with three backticks followed by the word run, like this:",
  "",
  "```run",
  "python3 script.py",
  "```",
  "",
  "Rules: one command per block, keep commands short and safe, and never run anything that wipes data or changes system settings. The user must approve each command before it runs, and the output will come back to you in the next message. Only use a run block when you really need the result.",
].join("\n");

type IncomingAttachment = {
  name: string;
  path: string;
  size: number;
  type: string;
};

type Turn = { role: "user" | "assistant"; content: unknown };

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let body: {
    agentId?: string;
    conversationId?: string;
    message?: string;
    attachments?: IncomingAttachment[];
    projectId?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const message = body.message?.trim() ?? "";

  // Only accept files stored in this user's own folder
  const attachments: IncomingAttachment[] = (
    Array.isArray(body.attachments) ? body.attachments : []
  )
    .filter(
      (a) =>
        a &&
        typeof a.path === "string" &&
        typeof a.name === "string" &&
        a.path.startsWith(`${user.id}/`)
    )
    .slice(0, 5)
    .map((a) => ({
      name: String(a.name).slice(0, 200),
      path: a.path,
      size: Number(a.size) || 0,
      type: String(a.type || ""),
    }));

  if (!body.agentId || (!message && attachments.length === 0)) {
    return NextResponse.json(
      { error: "Agent and a message or file are required" },
      { status: 400 }
    );
  }

  // 1. Load the agent (Row Level Security limits this to your own agents)
  const { data: agent, error: agentError } = await supabase
    .from("agents")
    .select("id, system_prompt, provider, model, api_key_id, skill_ids, computer_id")
    .eq("id", body.agentId)
    .single();

  if (agentError || !agent) {
    return NextResponse.json({ error: "Agent not found" }, { status: 404 });
  }
  if (!agent.api_key_id || !agent.provider || !agent.model) {
    return NextResponse.json(
      { error: "This agent has no API key or model set" },
      { status: 400 }
    );
  }

  const endpoint = chatUrl(agent.provider);
  const format = providerFormat(agent.provider);
  if (!endpoint || !format) {
    return NextResponse.json(
      { error: `${agent.provider} is not supported yet` },
      { status: 400 }
    );
  }

  const hasImages = attachments.some(
    (a) => imageMimeFor(a.name, a.type) !== null
  );
  if (hasImages && !supportsImages(agent.model)) {
    return NextResponse.json(
      {
        error: `${agent.model} can't read pictures. Pick a model marked 👁 on the Agents page, or remove the picture.`,
      },
      { status: 400 }
    );
  }

  // 2. Build the instructions: the agent's own prompt, its skills, and its computer
  let systemPrompt: string = agent.system_prompt;
  const skillIds: string[] = agent.skill_ids ?? [];
  if (skillIds.length > 0) {
    const { data: skills } = await supabase
      .from("skills")
      .select("name, instructions")
      .in("id", skillIds);
    if (skills && skills.length > 0) {
      const skillText = skills
        .map((s) => `Skill - ${s.name}:\n${s.instructions}`)
        .join("\n\n");
      systemPrompt = `${systemPrompt}\n\nYou also have these skills. Follow them:\n\n${skillText}`;
    }
  }
  if (agent.computer_id) {
    systemPrompt = `${systemPrompt}\n${COMPUTER_NOTE}`;
  }

  // 3. Fetch and decrypt the key (server only)
  const { data: encrypted, error: keyError } = await supabase.rpc(
    "get_api_key_secret",
    { key_id: agent.api_key_id }
  );
  if (keyError || !encrypted) {
    return NextResponse.json(
      { error: "Could not load the saved API key" },
      { status: 500 }
    );
  }

  let apiKey: string;
  try {
    apiKey = decrypt(encrypted);
  } catch {
    return NextResponse.json(
      { error: "Could not decrypt the saved API key" },
      { status: 500 }
    );
  }

  // 4. Find or create the conversation. A new chat can start inside a project.
  let conversationId = body.conversationId;
  if (!conversationId) {
    let projectId: string | null = null;
    if (body.projectId) {
      const { data: proj } = await supabase
        .from("projects")
        .select("id")
        .eq("id", body.projectId)
        .maybeSingle();
      projectId = proj?.id ?? null;
    }

    const { data: convo, error: convoError } = await supabase
      .from("conversations")
      .insert({
        user_id: user.id,
        agent_id: agent.id,
        title: (message || attachments[0]?.name || "New chat").slice(0, 50),
        project_id: projectId,
      })
      .select("id")
      .single();
    if (convoError || !convo) {
      return NextResponse.json(
        { error: convoError?.message ?? "Could not create conversation" },
        { status: 500 }
      );
    }
    conversationId = convo.id;
  }

  // Make sure we have a chat ID from here on
  if (!conversationId) {
    return NextResponse.json(
      { error: "Could not find or create the conversation" },
      { status: 500 }
    );
  }

  // 5. Save the user's message, with the list of attached files
  const { error: userMsgError } = await supabase.from("messages").insert({
    user_id: user.id,
    conversation_id: conversationId,
    role: "user",
    content: message,
    attachments,
  });
  if (userMsgError) {
    return NextResponse.json({ error: userMsgError.message }, { status: 500 });
  }

  // 6. Compact older messages into a summary, and load the recent ones
  const { summary, recent } = await compactHistory(
    supabase,
    conversationId,
    agent.provider,
    apiKey,
    agent.model
  );

  if (summary) {
    systemPrompt = `${systemPrompt}\n\nSummary of earlier messages in this chat, for context:\n${summary}`;
  }

  const history = recent as { role: "user" | "assistant"; content: string }[];

  // 7. Read the attached files: text goes into the message, pictures are sent as images
  let fileBlock = "";
  const images: { mime: string; data: string }[] = [];

  for (const att of attachments) {
    const { data: blob, error: dlError } = await supabase.storage
      .from("attachments")
      .download(att.path);

    if (dlError || !blob) {
      fileBlock += `\n\n[Could not read the attached file: ${att.name}]`;
      continue;
    }

    const mime = imageMimeFor(att.name, att.type);
    if (mime) {
      if (blob.size > MAX_IMAGE_BYTES) {
        fileBlock += `\n\n[Skipped ${att.name}: over 5 MB]`;
        continue;
      }
      const data = Buffer.from(await blob.arrayBuffer()).toString("base64");
      images.push({ mime, data });
      continue;
    }

    const text = (await blob.text()).slice(0, MAX_FILE_CHARS);
    fileBlock += `\n\n--- Attached file: ${att.name} ---\n${text}\n--- End of ${att.name} ---`;
  }

  const fallbackText = images.length
    ? "Please look at the attached picture."
    : "Please look at the attached file.";
  const userText = (message || fallbackText) + fileBlock;

  let userContent: unknown = userText;
  if (images.length > 0) {
    if (format === "anthropic") {
      userContent = [
        ...images.map((img) => ({
          type: "image",
          source: { type: "base64", media_type: img.mime, data: img.data },
        })),
        { type: "text", text: userText },
      ];
    } else {
      userContent = [
        { type: "text", text: userText },
        ...images.map((img) => ({
          type: "image_url",
          image_url: { url: `data:${img.mime};base64,${img.data}` },
        })),
      ];
    }
  }

  const turns: Turn[] =
    history.length > 0
      ? [...history.slice(0, -1), { role: "user", content: userContent }]
      : [{ role: "user", content: userContent }];

  // 7b. If this chat belongs to a project, add the project's instructions
  const { data: convoRow } = await supabase
    .from("conversations")
    .select("project_id")
    .eq("id", conversationId)
    .single();

  if (convoRow?.project_id) {
    const { data: proj } = await supabase
      .from("projects")
      .select("name, instructions")
      .eq("id", convoRow.project_id)
      .maybeSingle();
    if (proj?.instructions) {
      systemPrompt = `${systemPrompt}\n\nThis chat belongs to the project "${proj.name}". Follow these project instructions:\n\n${proj.instructions}`;
    }
  }

  // 8. Call the model (the request shape depends on the provider)
  const payload =
    format === "anthropic"
      ? {
          model: agent.model,
          max_tokens: 1024,
          system: systemPrompt,
          messages: turns,
        }
      : {
          model: agent.model,
          max_tokens: 1024,
          messages: [{ role: "system", content: systemPrompt }, ...turns],
        };

  let reply: string;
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
      return NextResponse.json(
        { error: `Model error (${res.status}): ${detail}` },
        { status: 502 }
      );
    }

    if (format === "anthropic") {
      reply = (json?.content ?? [])
        .filter((b: { type?: string }) => b.type === "text")
        .map((b: { text?: string }) => b.text ?? "")
        .join("");
    } else {
      reply = json?.choices?.[0]?.message?.content ?? "";
    }

    if (!reply) {
      return NextResponse.json(
        { error: "The model returned an empty reply" },
        { status: 502 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Could not reach the model provider" },
      { status: 502 }
    );
  }

  // 9. Pull out any commands the agent asked to run. They wait for approval.
  const commands = Array.from(reply.matchAll(RUN_BLOCK))
    .map((m) => m[1].trim().slice(0, 2000))
    .filter(Boolean)
    .slice(0, MAX_COMMANDS_PER_REPLY);

  let cleaned = reply.replace(RUN_BLOCK, "").trim();
  if (!cleaned && commands.length > 0) {
    cleaned = "I'd like to run this command:";
  }

  let pendingOut: { id: string; command: string }[] = [];
  if (commands.length > 0) {
    const { data: rows } = await supabase
      .from("pending_commands")
      .insert(
        commands.map((command) => ({
          user_id: user.id,
          conversation_id: conversationId,
          command,
        }))
      )
      .select("id, command");
    pendingOut = rows ?? [];
  }

  // 10. Save the reply
  await supabase.from("messages").insert({
    user_id: user.id,
    conversation_id: conversationId,
    role: "assistant",
    content: cleaned,
  });

  return NextResponse.json({
    conversationId,
    reply: cleaned,
    pending: pendingOut,
  });
}
