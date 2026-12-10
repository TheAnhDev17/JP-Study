import { Volume2 } from 'lucide-react';
import type { Issue } from '../../shared/types';
import { usePrefs } from '../prefs';

export const VERDICT_UI: Record<string, { label: string; cls: 'ok' | 'warn' | 'bad' }> = {
  correct: { label: 'Đúng', cls: 'ok' },
  good: { label: 'Tốt', cls: 'ok' },
  acceptable: { label: 'Tạm được', cls: 'warn' },
  ok: { label: 'Tạm được', cls: 'warn' },
  wrong: { label: 'Chưa đúng', cls: 'bad' },
  fix: { label: 'Cần sửa', cls: 'bad' },
};

/** Line of Japanese with a speak button. */
export function JpSay({ label, text }: { label: string; text: string }) {
  const { speak } = usePrefs();
  if (!text) return null;
  return (
    <div className="small">
      <span className="muted">{label}: </span>
      <span className="jp" style={{ fontSize: 16 }} lang="ja">{text}</span>
      <button className="btn icon ghost sm" onClick={() => speak(text)} aria-label={`Đọc: ${label}`}>
        <Volume2 size={14} />
      </button>
    </div>
  );
}

/** Verdict box shared by role-play turns, keigo rewrites and mails. */
export function Feedback({
  verdict,
  score,
  comment,
  corrected,
  natural,
  issues,
  answer,
}: {
  verdict: string;
  score?: number;
  comment: string;
  corrected?: string;
  natural?: string;
  issues: Issue[];
  answer?: string;
}) {
  const v = VERDICT_UI[verdict] ?? VERDICT_UI.ok;
  return (
    <div className={`result ${v.cls}`}>
      <div className="row">
        <b>{v.label}</b>
        {score !== undefined && <span className="small">{score}/100</span>}
      </div>
      {comment && <div className="small">{comment}</div>}
      {corrected && corrected !== answer?.trim() && <JpSay label="Sửa lại" text={corrected} />}
      {issues.length > 0 && (
        <ul className="issues small">
          {issues.map((x, i) => (
            <li key={i}>
              <span className="jp del">{x.part}</span> → <span className="jp ins">{x.fix}</span> <span className="muted">{x.why}</span>
            </li>
          ))}
        </ul>
      )}
      {natural && natural !== corrected && <JpSay label="Người Nhật hay nói" text={natural} />}
    </div>
  );
}
