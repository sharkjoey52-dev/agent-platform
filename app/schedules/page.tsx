"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

type Agent = { id: string; name: string };
type Task = {
  id: string;
  agent_id: string;
  title: string;
  prompt: string;
  repeat: string;
  next_run_at: string;
  last_run_at: string | null;
  active: boolean;
};

const REPEATS = [
  { id: "once", label: "Once" },
  { id: "hourly", label: "Every hour" },
  { id: "daily", label: "Every day" },
  { id: "weekly", label: "Every week" },
];

// Local date and time, in the format a date box expects
function toInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IE", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function SchedulesPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState("");
  const [agents, setAgents] = useState<Agent[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [agentId, setAgentId] = useState("");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [repeat, setRepeat] = useState("once");
  const [when, setWhen] = useState(() =>
    toInputValue(new Date(Date.now() + 60 * 60 * 1000))
  );
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const agentName = (id: string) =>
    agents.find((a) => a.id === id)?.name ?? "Unknown agent";

  const load = useCallback(async () => {
    const supabase = createClient();

    const { data: agentRows } = await supabase
      .from("agents")
      .select("id, name")
      .order("created_at", { ascending: false });
    setAgents(agentRows ?? []);
    setAgentId((current) => current || agentRows?.[0]?.id || "");

    const { data: taskRows } = await supabase
      .from("scheduled_tasks")
      .select("id, agent_id, title, prompt, repeat, next_run_at, last_run_at, active")
      .order("next_run_at", { ascending: true });
    setTasks(taskRows ?? []);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) {
        router.push("/login");
        return;
      }
      setUserId(data.user.id);
      setReady(true);
      load();
    });
  }, [router, load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const runAt = new Date(when);

    if (!agentId) {
      setMessage("Choose an agent first.");
      return;
    }
    if (isNaN(runAt.getTime()) || runAt.getTime() < Date.now() - 60000) {
      setMessage("Pick a time in the future.");
      return;
    }

    setSaving(true);
    setMessage("");

    const supabase = createClient();
    const { error } = await supabase.from("scheduled_tasks").insert({
      user_id: userId,
      agent_id: agentId,
      title: title.trim(),
      prompt: prompt.trim(),
      repeat,
      next_run_at: runAt.toISOString(),
      active: true,
    });

    if (error) {
      setMessage(error.message);
    } else {
      setTitle("");
      setPrompt("");
      setMessage("Scheduled.");
      load();
    }
    setSaving(false);
  }

  async function toggle(t: Task) {
    const supabase = createClient();
    const update: { active: boolean; next_run_at?: string } = {
      active: !t.active,
    };
    // Resuming a task whose time has passed starts it a minute from now
    if (!t.active && new Date(t.next_run_at).getTime() < Date.now()) {
      update.next_run_at = new Date(Date.now() + 60000).toISOString();
    }
    const { error } = await supabase
      .from("scheduled_tasks")
      .update(update)
      .eq("id", t.id);
    if (error) setMessage(error.message);
    else load();
  }

  async function remove(t: Task) {
    if (!window.confirm(`Delete "${t.title}"? Its chats are kept.`)) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("scheduled_tasks")
      .delete()
      .eq("id", t.id);
    if (error) setMessage(error.message);
    else load();
  }

  async function runNow(t: Task) {
    setBusyId(t.id);
    setMessage("");
    try {
      const res = await fetch(`/api/schedules/${t.id}/run`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      setMessage(
        res.ok && json.ok
          ? "Ran. Open Chat and look under Recents."
          : `Could not run: ${json.error ?? "unknown error"}`
      );
    } catch {
      setMessage("Could not reach the server");
    }
    setBusyId(null);
    load();
  }

  if (!ready) {
    return <main className="p-6">Loading...</main>;
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-3xl tracking-tight">Schedules</h1>
        <p className="mt-1 text-sm text-muted">
          Have an agent do something at a set time, once or on repeat. Each run
          is saved as a chat under Recents.
        </p>
      </div>

      <section className="card flex flex-col gap-4">
        <h2 className="text-lg font-semibold">New schedule</h2>

        {agents.length === 0 ? (
          <p className="text-sm text-yellow-400">
            Create an agent first (under Agents).
          </p>
        ) : (
          <form onSubmit={create} className="flex flex-col gap-3">
            <input
              type="text"
              placeholder="Name (e.g. Morning news)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="input"
            />

            <textarea
              placeholder="What should the agent do? (e.g. Summarise today's top 5 news stories for Ireland)"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              required
              rows={3}
              className="input"
            />

            <div className="grid gap-3 sm:grid-cols-3">
              <select
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
                className="input"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>

              <select
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                className="input"
              >
                {REPEATS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>

              <input
                type="datetime-local"
                value={when}
                onChange={(e) => setWhen(e.target.value)}
                required
                className="input"
              />
            </div>

            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "Saving..." : "Schedule it"}
            </button>
          </form>
        )}
        {message && <p className="text-sm text-yellow-400">{message}</p>}
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Your schedules</h2>
        {tasks.length === 0 ? (
          <p className="text-sm text-muted">No schedules yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {tasks.map((t) => {
              const label = REPEATS.find((r) => r.id === t.repeat)?.label ?? t.repeat;
              const done = t.repeat === "once" && !t.active && t.last_run_at;
              return (
                <li
                  key={t.id}
                  className="flex flex-col gap-2 rounded-xl border border-line bg-surface-2 px-4 py-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{t.title}</p>
                      <p className="text-sm text-muted">
                        {agentName(t.agent_id)} · {label}
                      </p>
                      <p className="text-sm text-muted">
                        {done
                          ? `Done. Ran ${formatWhen(t.last_run_at)}`
                          : t.active
                          ? `Next: ${formatWhen(t.next_run_at)}`
                          : "Paused"}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2 text-sm">
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => runNow(t)}
                        className="text-accent hover:text-accent-hover disabled:opacity-40"
                      >
                        {busyId === t.id ? "Running..." : "Run now"}
                      </button>
                      {!done && (
                        <button
                          type="button"
                          onClick={() => toggle(t)}
                          className="text-muted hover:text-foreground"
                        >
                          {t.active ? "Pause" : "Resume"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => remove(t)}
                        className="text-red-400 hover:text-red-300"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Link href="/chat" className="text-sm text-muted underline">
          Go to chat
        </Link>
      </section>
    </main>
  );
}
