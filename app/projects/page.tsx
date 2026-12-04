"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

type Project = {
  id: string;
  name: string;
  instructions: string;
  created_at: string;
};

export default function ProjectsPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [chatCounts, setChatCounts] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editInstructions, setEditInstructions] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();

    const { data } = await supabase
      .from("projects")
      .select("id, name, instructions, created_at")
      .order("created_at", { ascending: false });
    setProjects(data ?? []);

    const { data: convos } = await supabase
      .from("conversations")
      .select("project_id")
      .not("project_id", "is", null);

    const counts: Record<string, number> = {};
    for (const c of convos ?? []) {
      if (c.project_id) {
        counts[c.project_id] = (counts[c.project_id] ?? 0) + 1;
      }
    }
    setChatCounts(counts);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) {
        router.push("/login");
      } else {
        setUserId(data.user.id);
        load();
      }
    });
  }, [router, load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;

    setSaving(true);
    setMessage("");

    const supabase = createClient();
    const { error } = await supabase.from("projects").insert({
      user_id: userId,
      name: name.trim(),
      instructions: instructions.trim(),
    });

    if (error) {
      setMessage(error.message);
    } else {
      setName("");
      setInstructions("");
      setMessage("Project created.");
      load();
    }
    setSaving(false);
  }

  function startEdit(p: Project) {
    setEditingId(p.id);
    setEditName(p.name);
    setEditInstructions(p.instructions);
    setMessage("");
  }

  async function saveEdit(id: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from("projects")
      .update({
        name: editName.trim(),
        instructions: editInstructions.trim(),
      })
      .eq("id", id);

    if (error) {
      setMessage(error.message);
    } else {
      setEditingId(null);
      setMessage("Project saved.");
      load();
    }
  }

  async function remove(id: string) {
    const ok = window.confirm(
      "Delete this project? Its chats are kept, but they will no longer belong to it."
    );
    if (!ok) return;

    const supabase = createClient();
    const { error } = await supabase.from("projects").delete().eq("id", id);
    if (error) {
      setMessage(error.message);
    } else {
      load();
    }
  }

  if (userId === null) {
    return <main className="p-6">Loading...</main>;
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-3xl tracking-tight">Projects</h1>
        <p className="mt-1 text-sm text-muted">
          A project groups related chats. Its instructions apply to every chat
          inside it.
        </p>
      </div>

      <section className="card flex flex-col gap-4">
        <h2 className="text-lg font-semibold">New project</h2>
        <form onSubmit={create} className="flex flex-col gap-3">
          <input
            type="text"
            placeholder="Project name (e.g. Christmas exams)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="input"
          />
          <textarea
            placeholder="Instructions for this project (optional, e.g. Always explain step by step)"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={4}
            className="input"
          />
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? "Saving..." : "Create project"}
          </button>
        </form>
        {message && <p className="text-sm text-yellow-400">{message}</p>}
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Your projects</h2>
        {projects.length === 0 ? (
          <p className="text-sm text-muted">No projects yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {projects.map((p) => (
              <li
                key={p.id}
                className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3"
              >
                {editingId === p.id ? (
                  <>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="input"
                    />
                    <textarea
                      value={editInstructions}
                      onChange={(e) => setEditInstructions(e.target.value)}
                      rows={4}
                      className="input"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => saveEdit(p.id)}
                        className="btn-primary"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="btn-ghost"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">{p.name}</p>
                        <p className="text-sm text-muted">
                          {chatCounts[p.id] ?? 0} chat
                          {(chatCounts[p.id] ?? 0) === 1 ? "" : "s"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <button
                          type="button"
                          onClick={() => startEdit(p)}
                          className="text-sm text-muted hover:text-foreground"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(p.id)}
                          className="text-sm text-red-400 hover:text-red-300"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    {p.instructions && (
                      <p className="whitespace-pre-wrap text-sm text-[#c2c0b6]">
                        {p.instructions}
                      </p>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <Link href="/chat" className="text-sm text-muted underline">
          Go to chat
        </Link>
      </section>
    </main>
  );
}
