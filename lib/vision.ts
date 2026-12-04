// Used by both the browser and the server. No imports, so it's safe in both.

// Name patterns that suggest a model can read pictures.
// This is a best guess from the name, not a checked list.
const VISION_PATTERNS: RegExp[] = [
  /vision/i,
  /-vl\b/i,
  /\bvlm\b/i,
  /llava/i,
  /pixtral/i,
  /multimodal/i,
  /omni/i,
  /gpt-4o/i,
  /gpt-4\.1/i,
  /gpt-5/i,
  /gemini/i,
  /claude/i,
  /gemma-[34]/i,
  /llama-4/i,
];

export function supportsImages(model: string | null | undefined): boolean {
  if (!model) return false;
  return VISION_PATTERNS.some((p) => p.test(model));
}

export const IMAGE_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

// Returns the picture type for a file, or null if it isn't a picture
export function imageMimeFor(name: string, type?: string): string | null {
  if (type && Object.values(IMAGE_MIME).includes(type)) return type;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_MIME[ext] ?? null;
}
