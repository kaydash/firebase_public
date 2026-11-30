// Writing pad: a textarea with a mirror layer behind it that draws underlines at exact offsets.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { VerifiedError } from '../lib/check';

export interface Mark {
  mid: string; // stable id for DOM lookup
  start: number; // absolute offsets in the document
  end: number;
  kind: 'error' | 'checking';
  sentKey: string;
  err?: VerifiedError;
}

interface Props {
  text: string;
  marks: Mark[];
  activeMid: string | null;
  placeholder: string;
  onText: (next: string, typed: string) => void;
  onCaret: (pos: number) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  card: ReactNode;
}

export function Editor({ text, marks, activeMid, placeholder, onText, onCaret, textareaRef, card }: Props) {
  const mirrorRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [cardPos, setCardPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.max(ta.scrollHeight, 260)}px`;
  }, [text, textareaRef]);

  useLayoutEffect(() => {
    if (!activeMid || !mirrorRef.current || !wrapRef.current) {
      setCardPos(null);
      return;
    }
    const el = mirrorRef.current.querySelector<HTMLElement>(`[data-mid="${activeMid}"]`);
    if (!el) {
      setCardPos(null);
      return;
    }
    const wrap = wrapRef.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const maxLeft = Math.max(8, wrap.width - 340);
    setCardPos({ top: r.bottom - wrap.top + 10, left: Math.min(Math.max(0, r.left - wrap.left - 24), maxLeft) });
  }, [activeMid, text, marks]);

  const sorted = [...marks].sort((a, b) => a.start - b.start);
  const parts: ReactNode[] = [];
  let pos = 0;
  for (const m of sorted) {
    if (m.start < pos || m.end > text.length) continue;
    if (m.start > pos) parts.push(text.slice(pos, m.start));
    parts.push(
      <mark
        key={m.mid}
        data-mid={m.mid}
        className={`${m.kind === 'error' ? 'flag' : 'checking'}${m.mid === activeMid ? ' active' : ''}`}
      >
        {text.slice(m.start, m.end)}
      </mark>,
    );
    pos = m.end;
  }
  parts.push(text.slice(pos));
  parts.push('​');

  return (
    <div className="pad" ref={wrapRef}>
      <div className="pad-mirror" ref={mirrorRef} aria-hidden="true">
        {parts}
      </div>
      <textarea
        ref={textareaRef}
        className="pad-input"
        value={text}
        spellCheck={false}
        placeholder={placeholder}
        aria-label="RealWord writing pad"
        onChange={(e) => {
          const next = e.target.value;
          const typed = (e.nativeEvent as InputEvent).data ?? '';
          onText(next, typed);
        }}
        onClick={(e) => onCaret((e.target as HTMLTextAreaElement).selectionStart)}
        onKeyUp={(e) => {
          if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
            onCaret((e.target as HTMLTextAreaElement).selectionStart);
          }
        }}
      />
      {cardPos && card ? (
        <div className="card-anchor" style={{ top: cardPos.top, left: cardPos.left }}>
          {card}
        </div>
      ) : null}
    </div>
  );
}
