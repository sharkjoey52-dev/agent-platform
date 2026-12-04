"use client";

import { useEffect, useRef, useState } from "react";

// Uses the browser's built-in speech recognition. Hidden if the browser doesn't support it.
export default function VoiceButton({
  onText,
}: {
  onText: (text: string) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<any>(null);

  useEffect(() => {
    const w = window as any;
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  function toggle() {
    if (listening) {
      recRef.current?.stop();
      return;
    }

    const w = window as any;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = "en-IE";
    rec.continuous = false;
    rec.interimResults = false;

    rec.onresult = (e: any) => {
      const text = Array.from(e.results)
        .map((r: any) => r[0].transcript)
        .join(" ")
        .trim();
      if (text) onText(text);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);

    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  if (!supported) return null;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={listening ? "Stop listening" : "Speak your message"}
      title={listening ? "Stop listening" : "Speak your message"}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg transition ${
        listening
          ? "animate-pulse bg-red-500/30 text-red-300"
          : "text-[#c2c0b6] hover:bg-white/10"
      }`}
    >
      {listening ? "■" : "🎙"}
    </button>
  );
}
