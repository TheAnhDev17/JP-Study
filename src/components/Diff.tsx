/** Character diff (LCS) for short Japanese sentences: what to cut from the answer, what the fix adds. */
export type Op = { t: 'same' | 'del' | 'ins'; s: string };

export function diffChars(a: string, b: string): Op[] {
  const x = [...a];
  const y = [...b];
  const n = x.length;
  const m = y.length;
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops: Op[] = [];
  const push = (t: Op['t'], s: string) => {
    const last = ops[ops.length - 1];
    if (last?.t === t) last.s += s;
    else ops.push({ t, s });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      push('same', x[i]);
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) push('del', x[i++]);
    else push('ins', y[j++]);
  }
  while (i < n) push('del', x[i++]);
  while (j < m) push('ins', y[j++]);
  return ops;
}

/** side 'from': the answer, deletions marked; side 'to': the fix, insertions marked. */
export function DiffText({ from, to, side }: { from: string; to: string; side: 'from' | 'to' }) {
  const ops = diffChars(from, to).filter((o) => o.t === 'same' || (side === 'from' ? o.t === 'del' : o.t === 'ins'));
  return (
    <span className="jp diff" lang="ja">
      {ops.map((o, k) =>
        o.t === 'same' ? (
          <span key={k}>{o.s}</span>
        ) : o.t === 'del' ? (
          <del key={k} className="d-del">{o.s}</del>
        ) : (
          <ins key={k} className="d-ins">{o.s}</ins>
        ),
      )}
    </span>
  );
}
