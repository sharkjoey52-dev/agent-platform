import { E2B } from "e2b";

// How long a computer lives before E2B stops it
const SANDBOX_LIFETIME_MS = 10 * 60 * 1000;

// How long a single command may run
const COMMAND_TIMEOUT_MS = 60 * 1000;

// Output longer than this is cut short
export const MAX_OUTPUT = 8000;

export type RunResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

// Runs one command on the user's own E2B computer. Reuses the conversation's
// computer if it is still running, otherwise starts a new one.
export async function runInSandbox(
  apiKey: string,
  existingId: string | null,
  command: string
): Promise<{ sandboxId: string; result: RunResult }> {
  const client = new E2B({ apiKey });

  let sandbox: any = null;
  if (existingId) {
    try {
      sandbox = await client.Sandbox.connect(existingId);
    } catch {
      sandbox = null;
    }
  }
  if (!sandbox) {
    sandbox = await client.Sandbox.create({ timeoutMs: SANDBOX_LIFETIME_MS });
  }

  let result: RunResult;
  try {
    const r = await sandbox.commands.run(command, {
      timeoutMs: COMMAND_TIMEOUT_MS,
      cwd: "/home/user",
    });
    result = {
      exitCode: r.exitCode ?? 0,
      stdout: r.stdout ?? "",
      stderr: r.stderr ?? "",
    };
  } catch (err: any) {
    // A command that exits with an error is reported here, not as a crash
    result = {
      exitCode: err?.exitCode ?? 1,
      stdout: err?.stdout ?? "",
      stderr: err?.stderr || err?.message || "Command failed",
    };
  }

  return { sandboxId: sandbox.sandboxId, result };
}
