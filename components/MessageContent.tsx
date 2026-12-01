"use client";

import { useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// Code longer than this many lines becomes a downloadable file card
const SHORT_CODE_LINES = 50;

// Replies longer than this many characters also get a reply.md card
const LONG_REPLY = 1200;

const EXT: Record<string, string> = {
  python: "py", py: "py",
  javascript: "js", js: "js",
  typescript: "ts", ts: "ts",
  tsx: "tsx", jsx: "jsx",
  html: "html", css: "css", json: "json",
  bash: "sh", sh: "sh", shell: "sh",
  sql: "sql", markdown: "md", md: "md",
  yaml: "yml", yml: "yml", xml: "xml",
  java: "java", c: "c", cpp: "cpp",
  csharp: "cs", cs: "cs", go: "go",
  rust: "rs", php: "php", ruby: "rb",
  swift: "swift", kotlin: "kt",
  text: "txt", txt: "txt",
};

type FileItem = { name: string; content: string };

function extFor(lang: string): string {
  return EXT[lang.toLowerCase()] ?? "txt";
}

function sizeLabel(content: string): string {
  const bytes = new Blob([content]).size;
  const lines = content.split("\n").length;
  const size = bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
  return `${lines} lines · ${size}`;
}

// Works on secure pages and on plain http pages (like the Chromebook address)
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the older method
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function downloadFile(name: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Short code: a box with a Copy button, right in the reply
function InlineCode({ code, lang }: { code: string; lang: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    const ok = await copyText(code);
    setState(ok ? "copied" : "failed");
    setTimeout(() => setState("idle"), 1800);
  }

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-white/10 bg-[#1b1a19]">
      <div className="flex items-center justify-between border-b border-white/10 bg-[#2a2927] px-3 py-1.5 font-sans text-xs text-[#9b9a95]">
        <span>{lang || "code"}</span>
        <button
          type="button"
          onClick={copy}
          className="rounded px-2 py-0.5 transition hover:bg-white/10 hover:text-white"
        >
          {state === "copied"
            ? "Copied!"
            : state === "failed"
            ? "Select and copy"
            : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[13px] leading-6">
        <code className="text-[#e6e4dc]">{code}</code>
      </pre>
    </div>
  );
}

// Long code, or a whole long reply: a card that opens a viewer
function FileCard({
  file,
  onOpen,
}: {
  file: FileItem;
  onOpen: (file: FileItem) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(file)}
      className="my-3 flex w-full max-w-md items-center gap-3 rounded-xl border border-white/10 bg-[#2a2927] px-4 py-3 text-left font-sans transition hover:border-accent hover:bg-[#33322f]"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/20 text-lg">
        📄
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-[#ececec]">
          {file.name}
        </span>
        <span className="block text-xs text-[#9b9a95]">
          {sizeLabel(file.content)} · Click to open
        </span>
      </span>
    </button>
  );
}

function FileViewer({
  file,
  onClose,
}: {
  file: FileItem;
  onClose: () => void;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    const ok = await copyText(file.content);
    setState(ok ? "copied" : "failed");
    setTimeout(() => setState("idle"), 1800);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#1b1a19] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#2a2927] px-4 py-3 font-sans">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-[#9b9a95]">{sizeLabel(file.content)}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2 text-sm">
            <button
              type="button"
              onClick={copy}
              className="rounded-lg border border-white/10 px-3 py-1.5 transition hover:bg-white/10"
            >
              {state === "copied"
                ? "Copied!"
                : state === "failed"
                ? "Select and copy"
                : "Copy"}
            </button>
            <button
              type="button"
              onClick={() => downloadFile(file.name, file.content)}
              className="rounded-lg bg-accent px-3 py-1.5 font-medium text-white transition hover:bg-accent-hover"
            >
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-2 py-1.5 text-[#9b9a95] transition hover:bg-white/10 hover:text-white"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>
        <pre className="overflow-auto p-4 font-mono text-[13px] leading-6 text-[#e6e4dc]">
          <code>{file.content}</code>
        </pre>
      </div>
    </div>
  );
}

function buildComponents(
  onOpen: (file: FileItem) => void,
  nextName: (lang: string) => string
): Components {
  return {
    // Fenced code blocks: short ones inline, long ones as a file card
    pre({ children }) {
      const child = children as React.ReactElement<{
        className?: string;
        children?: React.ReactNode;
      }>;
      const lang =
        /language-([\w+-]+)/.exec(child?.props?.className ?? "")?.[1] ?? "text";
      const content = String(child?.props?.children ?? "").replace(/\n$/, "");
      const lines = content.split("\n").length;

      if (lines <= SHORT_CODE_LINES) {
        return <InlineCode code={content} lang={lang} />;
      }
      return (
        <FileCard
          file={{ name: nextName(lang), content }}
          onOpen={onOpen}
        />
      );
    },

    code({ children }) {
      return (
        <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.85em]">
          {children}
        </code>
      );
    },

    h1({ children }) {
      return (
        <h1 className="mb-3 mt-6 font-sans text-2xl font-semibold first:mt-0">
          {children}
        </h1>
      );
    },
    h2({ children }) {
      return (
        <h2 className="mb-2 mt-6 font-sans text-xl font-semibold first:mt-0">
          {children}
        </h2>
      );
    },
    h3({ children }) {
      return (
        <h3 className="mb-2 mt-5 font-sans text-lg font-semibold first:mt-0">
          {children}
        </h3>
      );
    },

    p({ children }) {
      return <p className="my-3 leading-7 first:mt-0 last:mb-0">{children}</p>;
    },

    strong({ children }) {
      return <strong className="font-semibold text-white">{children}</strong>;
    },

    ul({ children }) {
      return <ul className="my-3 list-disc space-y-1 pl-6">{children}</ul>;
    },
    ol({ children }) {
      return <ol className="my-3 list-decimal space-y-1 pl-6">{children}</ol>;
    },
    li({ children }) {
      return <li className="leading-7">{children}</li>;
    },

    blockquote({ children }) {
      return (
        <blockquote className="my-3 border-l-2 border-accent pl-4 italic text-[#c2c0b6]">
          {children}
        </blockquote>
      );
    },

    hr() {
      return <hr className="my-6 border-white/10" />;
    },

    a({ href, children }) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent underline underline-offset-2 hover:text-accent-hover"
        >
          {children}
        </a>
      );
    },

    table({ children }) {
      return (
        <div className="my-4 overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full border-collapse text-left font-sans text-sm">
            {children}
          </table>
        </div>
      );
    },
    th({ children }) {
      return (
        <th className="border-b border-white/10 bg-[#3a3937] px-3 py-2 align-top font-semibold">
          {children}
        </th>
      );
    },
    td({ children }) {
      return (
        <td className="border-b border-white/10 px-3 py-2 align-top">
          {children}
        </td>
      );
    },
  };
}

export default function MessageContent({ content }: { content: string }) {
  const [openFile, setOpenFile] = useState<FileItem | null>(null);

  // Number the long code files in order: snippet-1.py, snippet-2.js, and so on
  let counter = 0;
  const components = buildComponents(setOpenFile, (lang) => {
    counter += 1;
    return `snippet-${counter}.${extFor(lang)}`;
  });

  const isLong = content.length > LONG_REPLY;

  return (
    <div className="min-w-0 break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>

      {isLong && (
        <FileCard
          file={{ name: "reply.md", content }}
          onOpen={setOpenFile}
        />
      )}

      {openFile && (
        <FileViewer file={openFile} onClose={() => setOpenFile(null)} />
      )}
    </div>
  );
}
