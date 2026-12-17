"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Minimal typing of the Web Speech API (Chrome/Edge/Safari; not in Firefox). */
interface SpeechResultList { length: number; [i: number]: { isFinal: boolean; 0: { transcript: string } } }
interface SpeechRec {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: SpeechResultList }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type SpeechCtor = new () => SpeechRec;

function speechCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type SpeechError = "denied" | "no-speech" | "network" | "other";

/**
 * Dictation: start() listens until the user stops talking (or stop() is called).
 * `text` grows while they speak; `onFinal` gets the whole sentence at the end.
 */
export function useSpeech(lang: string, onFinal: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<SpeechError | null>(null);
  const rec = useRef<SpeechRec | null>(null);
  const finalRef = useRef(onFinal);
  finalRef.current = onFinal;

  useEffect(() => { setSupported(!!speechCtor()); return () => rec.current?.abort(); }, []);

  const start = useCallback(() => {
    const Ctor = speechCtor();
    if (!Ctor) return;
    rec.current?.abort();
    const r = new Ctor();
    r.lang = lang;
    r.continuous = false;
    r.interimResults = true;
    let finalText = "";
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += `${res[0].transcript} `; else interim += res[0].transcript;
      }
      setText(`${finalText}${interim}`.trim());
    };
    r.onerror = (e) => {
      setError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "denied"
        : e.error === "no-speech" ? "no-speech" : e.error === "network" ? "network" : e.error === "aborted" ? null : "other");
    };
    r.onend = () => {
      setListening(false);
      rec.current = null;
      if (finalText.trim()) finalRef.current(finalText.trim());
      else setError((e) => e ?? "no-speech"); // stopped without a word
    };
    setText(""); setError(null); setListening(true);
    rec.current = r;
    try { r.start(); } catch { setListening(false); setError("other"); }
  }, [lang]);

  const stop = useCallback(() => rec.current?.stop(), []);

  return { supported, listening, text, error, start, stop };
}
