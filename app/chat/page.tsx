"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import AgentAvatar, { normColor, normStyle } from "@/components/AgentAvatar";
import MessageContent from "@/components/MessageContent";
import VoiceButton from "@/components/VoiceButton";
import {
  ACCEPT,
  MAX_FILES,
  MAX_FILE_BYTES,
  formatSize,
  isAllowed,
  uploadAttachments,
  type Attachment,
} from "@/lib/uploads";
import { BUILTIN_COMMANDS, activeCommandQuery, type SlashCommand } from "@/lib/commands";

type Agent = {
  id: string;
  name: string;
  model: string | null;
  avatar_style: string | null;
  avatar_color: string | null;
};
type Convo = { id: string; title: string | null; project_id: string | null };
type Project = { id: string; name: string };
type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  attachments?: Attachment[];
};
type PendingCmd = { id: string; command: string };

export default function ChatPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState("");
  const [agents, setAgents] = useState<Agent[]>([]);
  const [agentId, setAgentId] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [convos, setConvos] = useState<Convo[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<PendingCmd[]>([]);
  const [commandBusy, setCommandBusy] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [savedCommands, setSavedCommands] = useState<SlashCommand[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [loadingConvo, setLoadingConvo] = useState(false);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const agent = agents.find((a) => a.id === agentId);
  const agentStyle = normStyle(agent?.avatar_style);
  const agentColor = normColor(agent?.avatar_color);

  const activeProjectId = conversationId
    ? (convos.find((c) => c.id === conversationId)?.project_id ?? null)
    : selectedProjectId || null;

  function projectName(id: string | null): string | null {
    if (!id) return null;
    return projects.find((p) => p.id === id)?.name ?? null;
  }

  // Commands matching what has been typed after the slash
  const allCommands = [...BUILTIN_COMMANDS, ...savedCommands];
  const commandQuery = activeCommandQuery(input);
  const commandMatches =
    commandQuery === null
      ? []
      : allCommands.filter((c) => c.slash.startsWith(commandQuery)).slice(0, 8);

  function pickCommand(c: SlashCommand) {
    setInput(c.text);
    setTimeout(() => textareaRef.current?.focus(), 0);
  }

  const loadConvos = useCallback(async (id: string) => {
    const supabase = createClient();
    const { data } = await supabase
      .from("conversations")
      .select("id, title, project_id")
      .eq("agent_id", id)
      .order("created_at", { ascending: false })
      .limit(30);
    setConvos(data ?? []);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) {
        router.push("/login");
        return;
      }
      setUserId(data.user.id);

      const res = await supabase
        .from("agents")
        .select("id, name, model, avatar_style, avatar_color")
        .order("created_at", { ascending: false });
      if (res.data) {
        setAgents(res.data);
        setAgentId(res.data[0]?.id ?? "");
      }

      const projRes = await supabase
        .from("projects")
        .select("id, name")
        .order("created_at", { ascending: false });
      setProjects(projRes.data ?? []);

      const cmdRes = await supabase
        .from("skills")
        .select("slash, name, instructions")
        .not("slash", "is", null);
      setSavedCommands(
        (cmdRes.data ?? []).map((s) => ({
          slash: s.slash as string,
          name: s.name as string,
          text: `${s.instructions as string}\n\n`,
          builtin: false,
        }))
      );

      setReady(true);
    });
  }, [router]);

  useEffect(() => {
    if (agentId) loadConvos(agentId);
  }, [agentId, loadConvos]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending, pending]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  function newChat() {
    setConversationId(null);
    setMessages([]);
    setPending([]);
    setPendingFiles([]);
    setError("");
    setSidebarOpen(false);
  }

  function selectAgent(id: string) {
    setAgentId(id);
    setConvos([]);
    newChat();
  }

  async function openConvo(id: string) {
    setError("");
    setSidebarOpen(false);
    setConversationId(id);
    setMessages([]);
    setLoadingConvo(true);

    const supabase = createClient();
    const { data } = await supabase
      .from("messages")
      .select("role, content, attachments")
      .eq("conversation_id", id)
      .in("role", ["user", "assistant"])
      .order("created_at", { ascending: true });

    const { data: waiting } = await supabase
      .from("pending_commands")
      .select("id, command")
      .eq("conversation_id", id)
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    setMessages(
      (data ?? []).map((m) => ({
        role: m.role as ChatMessage["role"],
        content: (m.content as string) ?? "",
        attachments: (m.attachments as Attachment[] | null) ?? [],
      }))
    );
    setPending((waiting ?? []) as PendingCmd[]);
    setLoadingConvo(false);
  }

  async function deleteConvo(id: string) {
    const supabase = createClient();
    const { error: delError } = await supabase
      .from("conversations")
      .delete()
      .eq("id", id);
    if (delError) {
      setError(delError.message);
      return;
    }
    if (id === conversationId) newChat();
    loadConvos(agentId);
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    const accepted: File[] = [];
    const rejected: string[] = [];

    for (const f of Array.from(list)) {
      if (!isAllowed(f)) {
        rejected.push(`${f.name} (file type not supported yet)`);
      } else if (f.size > MAX_FILE_BYTES) {
        rejected.push(`${f.name} (over 5 MB)`);
      } else {
        accepted.push(f);
      }
    }

    if (rejected.length > 0) {
      setError(`Not added: ${rejected.join(", ")}`);
    }
    setPendingFiles((current) => [...current, ...accepted].slice(0, MAX_FILES));
  }

  function onPickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    addFiles(e.target.files);
    e.target.value = "";
  }

  function removePending(index: number) {
    setPendingFiles((current) => current.filter((_, i) => i !== index));
  }

  async function postMessage(text: string, uploaded: Attachment[]) {
    const wasNew = !conversationId;
    setError("");
    setSending(true);
    setMessages((m) => [
      ...m,
      { role: "user", content: text, attachments: uploaded },
    ]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId,
          conversationId,
          message: text,
          attachments: uploaded,
          projectId: wasNew ? selectedProjectId || null : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Something went wrong");
      } else {
        setConversationId(json.conversationId);
        setMessages((m) => [...m, { role: "assistant", content: json.reply }]);
        setPending((p) => [...p, ...((json.pending ?? []) as PendingCmd[])]);
        if (wasNew) loadConvos(agentId);
      }
    } catch {
      setError("Could not reach the server");
    }
    setSending(false);
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if ((!text && pendingFiles.length === 0) || !agentId || sending) return;

    const filesToSend = pendingFiles;
    setInput("");
    setPendingFiles([]);
    setError("");

    let uploaded: Attachment[] = [];
    try {
      if (filesToSend.length > 0) {
        uploaded = await uploadAttachments(filesToSend, userId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
      setInput(text);
      setPendingFiles(filesToSend);
      return;
    }

    await postMessage(text, uploaded);
  }

  async function handleCommand(p: PendingCmd, action: "allow" | "deny") {
    setCommandBusy(p.id);
    setError("");

    const res = await fetch(`/api/commands/${p.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const json = await res.json().catch(() => ({}));
    setCommandBusy(null);
    setPending((list) => list.filter((x) => x.id !== p.id));

    if (!res.ok) {
      setError(json.error ?? "Could not run the command");
      return;
    }

    if (action === "deny") {
      await postMessage(
        `I didn't allow the command \`${p.command}\`. Carry on without it.`,
        []
      );
      return;
    }

    const shown = json.output ? json.output : "(no output)";
    await postMessage(
      `Output of \`${p.command}\` (exit code ${json.exitCode}):\n\n${shown}`,
      []
    );
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (commandMatches.length > 0 && e.key === "Tab") {
      e.preventDefault();
      pickCommand(commandMatches[0]);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  function addSpokenText(text: string) {
    setInput((current) => (current ? `${current} ${text}` : text));
  }

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  if (!ready) {
    return (
      <main className="flex h-dvh items-center justify-center bg-[#262624] text-[#9b9a95]">
        Loading...
      </main>
    );
  }

  return (
    <div className="flex h-dvh bg-[#262624] text-[#ececec]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/50 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-72 flex-col border-r border-white/10 bg-[#1f1e1d] transition-transform md:static md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-4 py-4">
          <Link href="/menu" className="flex items-center gap-2 font-semibold">
            <span className="inline-block h-5 w-5 rounded-md bg-[#d97757]" />
            AgentHub
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="text-[#9b9a95] hover:text-white md:hidden"
            aria-label="Close menu"
          >
            ✕
          </button>
        </div>

        <div className="px-3">
          <button
            onClick={newChat}
            className="flex w-full items-center gap-2 rounded-lg bg-[#d97757]/15 px-3 py-2 text-sm font-medium text-[#e8a085] transition hover:bg-[#d97757]/25"
          >
            <span className="text-lg leading-none">+</span> New chat
          </button>
        </div>

        <div className="mt-5 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 pb-3">
          <div>
            <div className="mb-1 flex items-center justify-between px-2">
              <span className="text-xs font-medium uppercase tracking-wide text-[#9b9a95]">
                Agents
              </span>
              <Link
                href="/agents"
                className="text-xs text-[#9b9a95] hover:text-white"
              >
                Manage
              </Link>
            </div>
            {agents.length === 0 ? (
              <p className="px-2 text-sm text-[#9b9a95]">
                No agents yet.{" "}
                <Link href="/agents" className="underline">
                  Create one
                </Link>
              </p>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {agents.map((a) => (
                  <li key={a.id}>
                    <button
                      onClick={() => selectAgent(a.id)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm transition ${
                        a.id === agentId
                          ? "bg-white/10 text-white"
                          : "text-[#c2c0b6] hover:bg-white/5"
                      }`}
                    >
                      <AgentAvatar
                        style={normStyle(a.avatar_style)}
                        color={normColor(a.avatar_color)}
                        size={28}
                      />
                      <span className="truncate">{a.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {agentId && (
            <div>
              <span className="mb-1 block px-2 text-xs font-medium uppercase tracking-wide text-[#9b9a95]">
                Recents
              </span>
              {convos.length === 0 ? (
                <p className="px-2 text-sm text-[#9b9a95]">No chats yet.</p>
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {convos.map((c) => {
                    const pName = projectName(c.project_id);
                    return (
                      <li key={c.id} className="group relative">
                        <button
                          onClick={() => openConvo(c.id)}
                          className={`w-full rounded-lg px-2 py-2 pr-8 text-left text-sm transition ${
                            c.id === conversationId
                              ? "bg-white/10 text-white"
                              : "text-[#c2c0b6] hover:bg-white/5"
                          }`}
                        >
                          <span className="block truncate">
                            {c.title || "Untitled chat"}
                          </span>
                          {pName && (
                            <span className="block truncate text-xs text-[#9b9a95]">
                              📁 {pName}
                            </span>
                          )}
                        </button>
                        <button
                          onClick={() => deleteConvo(c.id)}
                          className="absolute right-2 top-3 hidden text-xs text-[#9b9a95] hover:text-red-400 group-hover:block"
                          aria-label="Delete chat"
                        >
                          ✕
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-white/10 px-3 py-3">
          <div className="grid grid-cols-2 gap-1 text-sm text-[#c2c0b6]">
            <Link href="/menu" className="rounded-lg px-2 py-1.5 hover:bg-white/5">
              Menu
            </Link>
            <Link href="/projects" className="rounded-lg px-2 py-1.5 hover:bg-white/5">
              Projects
            </Link>
            <Link href="/skills" className="rounded-lg px-2 py-1.5 hover:bg-white/5">
              Skills
            </Link>
            <Link href="/schedules" className="rounded-lg px-2 py-1.5 hover:bg-white/5">
              Schedules
            </Link>
            <Link href="/computers" className="rounded-lg px-2 py-1.5 hover:bg-white/5">
              Computers
            </Link>
            <Link href="/connectors" className="rounded-lg px-2 py-1.5 hover:bg-white/5">
              Connectors
            </Link>
            <Link href="/dashboard" className="rounded-lg px-2 py-1.5 hover:bg-white/5">
              Keys
            </Link>
          </div>
          <button
            onClick={signOut}
            className="mt-2 w-full rounded-lg px-2 py-1.5 text-left text-sm text-[#9b9a95] hover:bg-white/5 hover:text-white"
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-6">
          <button
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg px-2 py-1 text-xl text-[#c2c0b6] hover:bg-white/5 md:hidden"
            aria-label="Open menu"
          >
            ☰
          </button>
          {agent && (
            <div className="flex min-w-0 items-center gap-3">
              <AgentAvatar style={agentStyle} color={agentColor} size={34} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{agent.name}</p>
                <p className="truncate text-xs text-[#9b9a95]">{agent.model}</p>
              </div>
            </div>
          )}

          {projects.length > 0 && !conversationId && (
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="ml-auto rounded-lg border border-white/10 bg-[#30302e] px-2 py-1 text-xs text-[#c2c0b6]"
              aria-label="Project for this new chat"
            >
              <option value="">No project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  📁 {p.name}
                </option>
              ))}
            </select>
          )}

          {conversationId && projectName(activeProjectId) && (
            <span className="ml-auto rounded-lg bg-white/5 px-2 py-1 text-xs text-[#c2c0b6]">
              📁 {projectName(activeProjectId)}
            </span>
          )}
        </header>

        <div className="flex-1 overflow-y-auto px-4">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-6">
            {agents.length === 0 ? (
              <div className="mt-24 text-center">
                <p className="font-serif text-3xl">Create your first agent</p>
                <p className="mt-2 text-sm text-[#9b9a95]">
                  You need an agent before you can chat.
                </p>
                <Link
                  href="/agents"
                  className="mt-5 inline-block rounded-lg bg-[#d97757] px-4 py-2 text-sm font-semibold text-white hover:bg-[#c6694a]"
                >
                  Go to Agents
                </Link>
              </div>
            ) : loadingConvo ? (
              <p className="mt-24 text-center text-sm text-[#9b9a95]">
                Loading chat...
              </p>
            ) : messages.length === 0 && pending.length === 0 ? (
              <div className="mt-20 flex flex-col items-center text-center">
                <div key={agentId} className="pop-in">
                  <AgentAvatar style={agentStyle} color={agentColor} size={88} />
                </div>
                <p className="mt-4 font-serif text-3xl sm:text-4xl">
                  How can {agent?.name ?? "I"} help you today?
                </p>
                {selectedProjectId && !conversationId && (
                  <p className="mt-2 text-sm text-[#9b9a95]">
                    Starting in 📁 {projectName(selectedProjectId)}
                  </p>
                )}
                <p className="mt-3 text-xs text-[#9b9a95]">
                  Type / for shortcuts
                </p>
              </div>
            ) : (
              messages.map((m, i) =>
                m.role === "user" ? (
                  <div key={i} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl bg-[#3a3937] px-4 py-2.5 text-[15px]">
                      {m.content && (
                        <div className="whitespace-pre-wrap">{m.content}</div>
                      )}
                      {m.attachments && m.attachments.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {m.attachments.map((a, j) => (
                            <span
                              key={`${a.path}-${j}`}
                              className="rounded-lg bg-black/20 px-2 py-1 text-xs"
                            >
                              📄 {a.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div key={i} className="flex gap-3">
                    <div className="pop-in mt-0.5">
                      <AgentAvatar
                        style={agentStyle}
                        color={agentColor}
                        size={34}
                      />
                    </div>
                    <div className="min-w-0 flex-1 font-serif text-[16px] leading-7">
                      <MessageContent content={m.content} />
                    </div>
                  </div>
                )
              )
            )}

            {pending.map((p) => (
              <div key={p.id} className="flex gap-3">
                <div className="mt-0.5 text-2xl">🖥️</div>
                <div className="min-w-0 flex-1 rounded-xl border border-accent/40 bg-[#2a2927] p-4">
                  <p className="text-sm text-[#c2c0b6]">
                    {agent?.name ?? "The agent"} wants to run this on its
                    computer:
                  </p>
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-[#1b1a19] p-3 font-mono text-[13px] leading-6">
                    <code>{p.command}</code>
                  </pre>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={commandBusy !== null}
                      onClick={() => handleCommand(p, "allow")}
                      className="rounded-lg bg-[#d97757] px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-[#c6694a] disabled:opacity-40"
                    >
                      {commandBusy === p.id ? "Running..." : "Allow"}
                    </button>
                    <button
                      type="button"
                      disabled={commandBusy !== null}
                      onClick={() => handleCommand(p, "deny")}
                      className="rounded-lg border border-white/10 px-3 py-1.5 text-sm text-[#c2c0b6] transition hover:bg-white/10 disabled:opacity-40"
                    >
                      Deny
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-3">
                <div className="pop-in">
                  <AgentAvatar
                    style={agentStyle}
                    color={agentColor}
                    size={46}
                    thinking
                  />
                </div>
                <span className="text-sm text-[#9b9a95]">Thinking...</span>
              </div>
            )}

            {error && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                {error}
              </p>
            )}

            <div ref={bottomRef} />
          </div>
        </div>

        {agents.length > 0 && (
          <div className="px-4 pb-4">
            <div className="relative mx-auto w-full max-w-3xl">
              {commandMatches.length > 0 && (
                <div className="absolute bottom-full left-0 right-0 mb-2 overflow-hidden rounded-xl border border-white/10 bg-[#30302e] shadow-2xl">
                  {commandMatches.map((c) => (
                    <button
                      key={c.slash}
                      type="button"
                      onClick={() => pickCommand(c)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm transition hover:bg-white/10"
                    >
                      <span>
                        <span className="font-mono text-[#e8a085]">/{c.slash}</span>
                        <span className="ml-3 text-[#c2c0b6]">{c.name}</span>
                      </span>
                      {!c.builtin && (
                        <span className="text-xs text-[#9b9a95]">yours</span>
                      )}
                    </button>
                  ))}
                  <p className="border-t border-white/10 px-4 py-1.5 text-xs text-[#9b9a95]">
                    Tab to pick the first one
                  </p>
                </div>
              )}

              {pendingFiles.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2">
                  {pendingFiles.map((f, i) => (
                    <span
                      key={`${f.name}-${i}`}
                      className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#30302e] px-2.5 py-1 text-xs"
                    >
                      📄
                      <span className="max-w-[160px] truncate">{f.name}</span>
                      <span className="text-[#9b9a95]">{formatSize(f.size)}</span>
                      <button
                        type="button"
                        onClick={() => removePending(i)}
                        className="text-[#9b9a95] hover:text-white"
                        aria-label={`Remove ${f.name}`}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <form
                onSubmit={send}
                className="flex w-full items-end gap-2 rounded-2xl border border-white/10 bg-[#30302e] p-2 shadow-lg focus-within:border-white/25"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPT}
                  className="hidden"
                  onChange={onPickFiles}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sending || pendingFiles.length >= MAX_FILES}
                  aria-label="Attach a file"
                  title="Attach a file"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg text-[#c2c0b6] transition hover:bg-white/10 disabled:opacity-40"
                >
                  📎
                </button>
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onKeyDown}
                  rows={1}
                  placeholder={`Message ${agent?.name ?? "your agent"}  (type / for shortcuts)`}
                  className="max-h-52 flex-1 resize-none bg-transparent px-3 py-2 text-[15px] outline-none placeholder:text-[#9b9a95]"
                />
                <VoiceButton onText={addSpokenText} />
                <button
                  type="submit"
                  disabled={sending || (!input.trim() && pendingFiles.length === 0)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#d97757] text-lg font-bold text-white transition hover:bg-[#c6694a] disabled:opacity-40"
                  aria-label="Send"
                >
                  ↑
                </button>
              </form>
              <p className="mt-2 text-center text-xs text-[#9b9a95]">
                Enter to send, Shift+Enter for a new line
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
