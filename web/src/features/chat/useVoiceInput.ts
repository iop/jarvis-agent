import { useCallback, useRef, useState } from 'react';

/**
 * The part of the Web Speech API used here. Chromium-based browsers expose it, sometimes only
 * under the `webkit` prefix. Recognition runs in the browser; Chromium sends the audio to its
 * speech service, not to Jarvis.
 */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * The languages the owner dictates in. The Web Speech API cannot detect the language, so it is
 * picked by hand; the choice is kept in this browser only.
 */
export const DICTATION_LANGUAGES = [
  { code: 'en-US', label: 'English', short: 'EN' },
  { code: 'uk-UA', label: 'Ukrainian', short: 'UK' },
  { code: 'ru-RU', label: 'Russian', short: 'RU' },
] as const;
const LANG_KEY = 'jarvis.dictationLang';
const DEFAULT_LANG = 'ru-RU';

function storedLang(): string {
  try {
    const value = localStorage.getItem(LANG_KEY);
    if (DICTATION_LANGUAGES.some((l) => l.code === value)) return value!;
  } catch {
    // Storage blocked or unavailable: fall back to the default.
  }
  return DEFAULT_LANG;
}

/** One utterance per press: the recognised text goes to `onTranscript`, nothing is sent. */
export function useVoiceInput(onTranscript: (text: string) => void) {
  const Ctor = recognitionCtor();
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState(storedLang);
  const active = useRef<Recognition | null>(null);

  const chooseLang = useCallback((code: string) => {
    setLang(code);
    try {
      localStorage.setItem(LANG_KEY, code);
    } catch {
      // Not remembered after a reload; the choice still applies now.
    }
  }, []);

  const toggle = useCallback(() => {
    if (active.current) {
      active.current.stop();
      return;
    }
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript.trim();
      if (text) onTranscript(text);
    };
    rec.onerror = (event) => setError(event.error);
    rec.onend = () => {
      active.current = null;
      setListening(false);
    };
    active.current = rec;
    setError(null);
    setListening(true);
    rec.start();
  }, [Ctor, lang, onTranscript]);

  return {
    supported: Ctor !== null,
    listening,
    error,
    toggle,
    lang,
    chooseLang,
    languages: DICTATION_LANGUAGES,
  };
}
