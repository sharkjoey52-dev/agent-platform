import { createClient } from "@/lib/supabase/client";
import { IMAGE_MIME, imageMimeFor } from "@/lib/vision";

export type Attachment = {
  name: string;
  path: string;
  size: number;
  type: string;
};

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES = 5;

const TEXT_EXTENSIONS = [
  "txt", "md", "csv", "tsv", "json", "log", "ini", "toml", "yml", "yaml", "xml",
  "py", "js", "ts", "tsx", "jsx", "html", "css", "sql", "sh",
  "java", "c", "cpp", "cs", "go", "rs", "php", "rb", "swift", "kt",
];

export const ACCEPT = [...TEXT_EXTENSIONS, ...Object.keys(IMAGE_MIME)]
  .map((e) => `.${e}`)
  .join(",");

export function isAllowed(file: File): boolean {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return (
    TEXT_EXTENSIONS.includes(ext) ||
    file.type.startsWith("text/") ||
    file.type === "application/json" ||
    imageMimeFor(file.name, file.type) !== null
  );
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// crypto.randomUUID only exists on https pages, so use a simple id instead
function randomId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function uploadAttachments(
  files: File[],
  userId: string
): Promise<Attachment[]> {
  const supabase = createClient();
  const uploaded: Attachment[] = [];

  for (const file of files) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${userId}/${randomId()}-${safeName}`;

    const { error } = await supabase.storage
      .from("attachments")
      .upload(path, file, {
        contentType: file.type || "text/plain",
        upsert: false,
      });

    if (error) {
      throw new Error(`Could not upload ${file.name}: ${error.message}`);
    }

    uploaded.push({ name: file.name, path, size: file.size, type: file.type });
  }

  return uploaded;
}
