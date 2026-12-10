import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Settings } from '../shared/types';
import { api } from './api';

interface Prefs {
  settings: Settings | null;
  update: (p: Partial<Settings>) => Promise<void>;
  speak: (text: string, rate?: number) => void;
  /** read several lines one after another; `onLine(i)` fires as each starts, `onLine(-1)` at the end */
  speakAll: (lines: string[], onLine?: (i: number) => void) => void;
  voices: SpeechSynthesisVoice[];
}

const Ctx = createContext<Prefs>({ settings: null, update: async () => {}, speak: () => {}, speakAll: () => {}, voices: [] });

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    api.settings().then(setSettings).catch(() => {});
    const load = () => setVoices(speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').startsWith('ja')));
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
    return () => speechSynthesis.removeEventListener('voiceschanged', load);
  }, []);

  const update = useCallback(async (p: Partial<Settings>) => setSettings(await api.putSettings(p)), []);

  const speak = useCallback(
    (text: string, rate?: number) => {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      const v = voices.find((x) => x.name === settings?.voice) ?? voices[0];
      if (v) u.voice = v;
      u.rate = rate ?? settings?.rate ?? 0.9;
      speechSynthesis.speak(u);
    },
    [voices, settings?.voice, settings?.rate],
  );

  const speakAll = useCallback(
    (lines: string[], onLine?: (i: number) => void) => {
      speechSynthesis.cancel();
      const v = voices.find((x) => x.name === settings?.voice) ?? voices[0];
      lines.forEach((text, i) => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ja-JP';
        if (v) u.voice = v;
        u.rate = settings?.rate ?? 0.9;
        u.onstart = () => onLine?.(i);
        if (i === lines.length - 1) u.onend = () => onLine?.(-1);
        speechSynthesis.speak(u);
      });
    },
    [voices, settings?.voice, settings?.rate],
  );

  return <Ctx.Provider value={{ settings, update, speak, speakAll, voices }}>{children}</Ctx.Provider>;
}

export const usePrefs = () => useContext(Ctx);
