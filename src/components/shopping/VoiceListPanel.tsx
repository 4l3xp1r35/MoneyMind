"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { useSpeech } from "@/hooks/useSpeech";
import { LIST_ICONS, parseQuickItem } from "@/lib/shopping";
import { parseVoiceAdd, parseVoiceList, type VoiceItem } from "@/lib/voiceList";

const SPEECH_LANG: Record<string, string> = { pt: "pt-PT", en: "en-US" };

function MicIcon({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0" /><path d="M12 17v4" /><path d="M8 21h8" />
    </svg>
  );
}
export { MicIcon };

/**
 * "Cria uma lista de supermercado com água arroz leite pão" → a list with its items.
 * Speak (or type the sentence), check the preview, create. Shared by the desktop page and the mobile sheet.
 */
export default function VoiceListPanel({ onCreate, onCancel, inputCls, mobile }: {
  onCreate: (name: string, icon: string, items: { name: string; quantity: number }[]) => Promise<string | null>;
  onCancel?: () => void; inputCls: string; mobile?: boolean;
}) {
  const { t, locale } = useI18n();
  const [sentence, setSentence] = useState("");
  const [name, setName] = useState("");
  const [icon, setIcon] = useState(LIST_ICONS[0]);
  const [itemsText, setItemsText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notUnderstood, setNotUnderstood] = useState(false);

  function interpret(s: string) {
    const l = parseVoiceList(s);
    setNotUnderstood(!l);
    if (!l) return;
    setName(l.name); setIcon(l.icon);
    setItemsText(l.items.map((i) => (i.quantity > 1 ? `${i.name} x${i.quantity}` : i.name)).join("\n"));
  }

  const speech = useSpeech(SPEECH_LANG[locale] ?? "en-US", (text) => { setSentence(text); interpret(text); });

  // Opened from the mic button: start listening straight away
  const started = useRef(false);
  const { supported, start } = speech;
  useEffect(() => {
    if (supported && !started.current) { started.current = true; start(); }
  }, [supported, start]);

  const items = itemsText.split("\n").map((l) => l.trim()).filter(Boolean).map(parseQuickItem).filter((i) => i.name);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true); setError(null);
    try {
      const err = await onCreate(name.trim(), icon, items);
      if (err) setError(t(err));
    } finally { setSaving(false); }
  }

  const speechError = speech.error === "denied" ? t("Microphone access was blocked. Allow it in the browser to dictate.")
    : speech.error === "no-speech" ? t("I didn't hear anything. Tap the microphone and try again.")
    : speech.error ? t("Voice recognition failed. You can type the sentence instead.") : null;

  const big = mobile ? "text-lg" : "text-sm";
  const hasPreview = !!(name || itemsText);

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex items-start gap-3">
        {speech.supported && (
          <button type="button" onClick={() => (speech.listening ? speech.stop() : speech.start())}
            aria-label={speech.listening ? t("Stop listening") : t("Speak")} aria-pressed={speech.listening}
            className={`relative shrink-0 ${mobile ? "w-16 h-16" : "w-12 h-12"} rounded-full flex items-center justify-center text-white transition-colors ${speech.listening ? "bg-red-600 hover:bg-red-700" : "bg-emerald-700 hover:bg-emerald-800"}`}>
            {speech.listening && <span aria-hidden className="absolute inset-0 rounded-full bg-red-500/40 animate-ping motion-reduce:animate-none" />}
            <span className="relative"><MicIcon size={mobile ? 28 : 22} /></span>
          </button>
        )}
        <div className="flex-1 min-w-0">
          <p className={`${big} font-medium text-slate-800 dark:text-slate-100`} aria-live="polite">
            {speech.listening ? (speech.text || t("Listening… say the list and what goes in it.")) : speech.supported ? t("Tap the microphone and say the list.") : t("Type the sentence — your browser can't dictate.")}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("e.g. “Create a supermarket list with water, rice, milk and bread”")}</p>
        </div>
      </div>

      {!speech.listening && (
        <div className="flex gap-2">
          <input value={sentence} onChange={(e) => setSentence(e.target.value)} maxLength={1000}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); interpret(sentence); } }}
            aria-label={t("What you said")} placeholder={t("…or type it here")} className={inputCls} />
          <button type="button" onClick={() => interpret(sentence)} disabled={!sentence.trim()}
            className="shrink-0 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50">{t("Read")}</button>
        </div>
      )}
      {speechError && <p className="text-sm text-amber-700 dark:text-amber-400">{speechError}</p>}
      {notUnderstood && <p className="text-sm text-amber-700 dark:text-amber-400">{t("I couldn't find a list in that sentence.")}</p>}

      {hasPreview && !speech.listening && (
        <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
          <div className="flex flex-wrap gap-1">
            {LIST_ICONS.map((ic) => (
              <button key={ic} type="button" onClick={() => setIcon(ic)} aria-label={ic} aria-pressed={icon === ic}
                className={`${mobile ? "w-10 h-10" : "w-8 h-8"} rounded-lg text-lg ${icon === ic ? "bg-emerald-100 dark:bg-emerald-900/50 ring-2 ring-emerald-500" : "hover:bg-slate-100 dark:hover:bg-slate-800"}`}>{ic}</button>
            ))}
          </div>
          <div>
            <label htmlFor="voice-list-name" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("List name")}</label>
            <input id="voice-list-name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label htmlFor="voice-list-items" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t("Items — one per line")} {items.length > 0 && <span className="tabular-nums">({items.length})</span>}
            </label>
            <textarea id="voice-list-items" rows={Math.min(10, Math.max(3, items.length + 1))} value={itemsText} onChange={(e) => setItemsText(e.target.value)}
              className={`${inputCls} resize-y leading-snug`} />
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving || speech.listening || !name.trim()}
          className={`${mobile ? "flex-1 py-3 rounded-2xl text-lg" : "px-4 py-2 rounded-lg text-sm"} font-semibold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50`}>
          {saving ? t("Saving…") : items.length ? t("Create list with {n} items", { n: items.length }) : t("Create list")}
        </button>
        {onCancel && !mobile && (
          <button type="button" onClick={onCancel} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">{t("Cancel")}</button>
        )}
      </div>
    </form>
  );
}

/**
 * Mic inside an open list: "adiciona 2 leites e pão" adds the items straight away.
 * Renders nothing when the browser can't dictate. `onStatus` shows what is being heard (or why it failed).
 */
export function VoiceAddButton({ onItems, onStatus, className }: {
  onItems: (items: VoiceItem[]) => void; onStatus: (text: string | null) => void; className: string;
}) {
  const { t, locale } = useI18n();
  const speech = useSpeech(SPEECH_LANG[locale] ?? "en-US", (text) => {
    const items = parseVoiceAdd(text);
    if (items.length) { onStatus(null); onItems(items); }
    else onStatus(t("I didn't understand any item."));
  });
  const { listening, text, error } = speech;
  useEffect(() => {
    if (listening) onStatus(text || t("Listening… say the items."));
    else if (error === "denied") onStatus(t("Microphone access was blocked. Allow it in the browser to dictate."));
    else if (error === "no-speech") onStatus(t("I didn't hear anything. Tap the microphone and try again."));
    else if (error) onStatus(t("Voice recognition failed. You can type the sentence instead."));
  }, [listening, text, error, onStatus, t]);
  if (!speech.supported) return null;
  return (
    <button type="button" onClick={() => (listening ? speech.stop() : speech.start())}
      aria-label={listening ? t("Stop listening") : t("Add items by voice")} title={t("Add items by voice")} aria-pressed={listening}
      className={`relative ${className} ${listening ? "!bg-red-600 !text-white" : ""}`}>
      {listening && <span aria-hidden className="absolute inset-0 rounded-[inherit] bg-red-500/40 animate-ping motion-reduce:animate-none" />}
      <span className="relative"><MicIcon size={20} /></span>
    </button>
  );
}
