"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Connection = {
  id: string;
  provider: string;
  label: string | null;
  secret_last4: string | null;
  created_at: string;
};

type AgentRow = {
  id: string;
  name: string;
  computer_id: string | null;
};

const HINTS: Record<string, string> = {
  E2B: "Sign up at e2b.dev, open the dashboard, then API Keys. It starts with e2b_.",
  "Vercel Sandbox":
    "Needs a team ID, a project ID and an access token from your Vercel account settings.",
};

export default function ComputersPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [agents, setAgents] = useState<AgentRow[]>([]);
  const [provider, setProvider] = useState("E2B");
  const [label, setLabel] = useState("");
  const [secret, setSecret] = useState("");
  const [teamId, setTeamId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [message, setMessage] = useState("");
  const [attachMessage, setAttachMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();

    const res = await fetch("/api/computers");
    if (res.ok) {
      const json = await res.json();
      setConnections(json.connections);
    }

    const agentsRes = await supabase
      .from("agents")
      .select("id, name, computer_id")
      .order("created_at", { ascending: false });
    if (agentsRes.data) setAgents(agentsRes.data);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) {
        router.push("/login");
      } else {
        setReady(true);
        load();
      }
    });
  }, [router, load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage("");

    const res = await fetch("/api/computers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, label, secret, teamId, projectId }),
    });
    const json = await res.json();

    if (res.ok) {
      setSecret("");
      setLabel("");
      setTeamId("");
      setProjectId("");
      setMessage("Computer connection saved.");
      load();
    } else {
      setMessage(json.error ?? "Something went wrong");
    }
    setSaving(false);
  }

  async function remove(id: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from("sandbox_connections")
      .delete()
      .eq("id", id);
    if (error) {
      setMessage(error.message);
    } else {
      load();
    }
  }

  async function attach(agentId: string, computerId: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from("agents")
      .update({ computer_id: computerId || null })
      .eq("id", agentId);
    if (error) {
      setAttachMessage(error.message);
    } else {
      setAttachMessage("Saved.");
      load();
    }
  }

  if (!ready) {
    return <main className="p-6">Loading...</main>;
  }

  const e2bConnections = connections.filter((c) => c.provider === "E2B");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-3xl tracking-tight">Computers</h1>
        <p className="mt-1 text-sm text-muted">
          Connect your own sandbox service. Agents run commands there, and you
          pay that service directly. Keys are encrypted and never shown back.
        </p>
      </div>

      <section className="card flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Connect a service</h2>
        <form onSubmit={save} className="flex flex-col gap-3">
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="input"
          >
            <option value="E2B">E2B</option>
            <option value="Vercel Sandbox">Vercel Sandbox</option>
          </select>

          <p className="text-xs text-muted">{HINTS[provider]}</p>

          <input
            type="text"
            placeholder="Label (optional, e.g. My sandbox)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="input"
          />

          {provider === "Vercel Sandbox" && (
            <>
              <input
                type="text"
                placeholder="Team ID"
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                required
                className="input"
              />
              <input
                type="text"
                placeholder="Project ID"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                required
                className="input"
              />
            </>
          )}

          <input
            type="password"
            placeholder={
              provider === "E2B"
                ? "Paste your E2B API key"
                : "Paste your access token"
            }
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            required
            autoComplete="off"
            className="input"
          />

          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? "Saving..." : "Save connection"}
          </button>
        </form>
        {message && <p className="text-sm text-yellow-400">{message}</p>}
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Use with agents</h2>
        {agents.length === 0 ? (
          <p className="text-sm text-muted">Create an agent first.</p>
        ) : e2bConnections.length === 0 ? (
          <p className="text-sm text-muted">
            Connect an E2B computer above to attach it to an agent.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {agents.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2"
              >
                <span className="min-w-0 truncate font-medium">{a.name}</span>
                <select
                  value={a.computer_id ?? ""}
                  onChange={(e) => attach(a.id, e.target.value)}
                  className="input max-w-[55%]"
                >
                  <option value="">No computer</option>
                  {e2bConnections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label || "E2B"} (ending in {c.secret_last4 ?? "????"})
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        )}
        {attachMessage && (
          <p className="text-sm text-yellow-400">{attachMessage}</p>
        )}
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Your connections</h2>
        {connections.length === 0 ? (
          <p className="text-sm text-muted">No connections yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {connections.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {c.provider}
                    {c.label ? ` - ${c.label}` : ""}
                  </p>
                  <p className="text-sm text-muted">
                    ending in {c.secret_last4 ?? "????"}
                  </p>
                </div>
                <button
                  onClick={() => remove(c.id)}
                  className="shrink-0 text-sm text-red-400 hover:text-red-300"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
