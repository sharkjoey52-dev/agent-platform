export type SlashCommand = {
  slash: string;
  name: string;
  text: string;
  builtin: boolean;
};

export const BUILTIN_COMMANDS: SlashCommand[] = [
  {
    slash: "summarise",
    name: "Summarise",
    text: "Summarise the following in a few clear bullet points:\n\n",
    builtin: true,
  },
  {
    slash: "explain",
    name: "Explain simply",
    text: "Explain this simply, as if to someone new to the topic:\n\n",
    builtin: true,
  },
  {
    slash: "translate",
    name: "Translate to Irish English",
    text: "Translate the following into plain, friendly English:\n\n",
    builtin: true,
  },
  {
    slash: "fix",
    name: "Fix this code",
    text: "Find and fix the problem in this code. Explain what was wrong:\n\n",
    builtin: true,
  },
];

// Turns a name into a short command word: "My Study Tips" -> "my-study-tips"
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

// Finds the command word being typed at the start of the message, if any.
// Returns the partial word (without the slash) or null.
export function activeCommandQuery(input: string): string | null {
  const match = /^\/([a-z0-9-]*)$/i.exec(input.trimStart());
  return match ? match[1].toLowerCase() : null;
}
