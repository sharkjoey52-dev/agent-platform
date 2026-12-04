import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { encrypt } from "@/lib/crypto";

const PROVIDERS = ["E2B", "Vercel Sandbox"];

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("sandbox_connections")
    .select("id, provider, label, secret_last4, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ connections: data });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let body: {
    provider?: string;
    label?: string;
    secret?: string;
    teamId?: string;
    projectId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const provider = body.provider?.trim() ?? "";
  const secret = body.secret?.trim() ?? "";
  const label = body.label?.trim() || null;

  if (!PROVIDERS.includes(provider)) {
    return NextResponse.json({ error: "Unknown provider" }, { status: 400 });
  }
  if (!secret) {
    return NextResponse.json({ error: "The key is required" }, { status: 400 });
  }

  // Vercel Sandbox also needs a team ID and project ID
  let extra: Record<string, string> = {};
  if (provider === "Vercel Sandbox") {
    const teamId = body.teamId?.trim() ?? "";
    const projectId = body.projectId?.trim() ?? "";
    if (!teamId || !projectId) {
      return NextResponse.json(
        { error: "Vercel Sandbox needs a team ID and a project ID" },
        { status: 400 }
      );
    }
    extra = { teamId, projectId };
  }

  // Insert without asking for the row back, which avoids the read check
  const { error } = await supabase.from("sandbox_connections").insert({
    user_id: user.id,
    provider,
    label,
    encrypted_secret: encrypt(secret),
    secret_last4: secret.slice(-4),
    extra,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
