import { useMemo } from 'react';
import katex from 'katex';
import { fixNewlines } from '../lib/text.js';
import 'katex/dist/katex.min.css';

// A deliberately small renderer for the markup lesson text uses: paragraphs,
// "- " bullet lines, **bold**, `inline code`, ``` fenced code blocks, and maths
// written as $inline$ or $$display$$ (rendered with KaTeX).
//
// Everything is built from real React elements, so text can never inject markup.
// The one exception is the maths: KaTeX returns an HTML string, which is set with
// dangerouslySetInnerHTML. That is acceptable here because KaTeX escapes the text
// it is given and, with `trust: false` (the default, stated explicitly below),
// refuses the commands that could emit links, images or raw HTML. A formula it
// cannot parse is shown as plain red text instead of throwing.
const KATEX_OPTIONS = { throwOnError: false, trust: false, strict: 'ignore', maxExpand: 200, maxSize: 20 };

function Formula({ tex, display }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { ...KATEX_OPTIONS, displayMode: display });
    } catch {
      return null;
    }
  }, [tex, display]);
  if (html === null) return <code className="text-rose-300">{tex}</code>;
  return display
    ? <div className="my-3 overflow-x-auto text-slate-100" dangerouslySetInnerHTML={{ __html: html }} />
    : <span className="text-slate-100" dangerouslySetInnerHTML={{ __html: html }} />;
}

// Models sometimes write maths as \( ... \) or \[ ... \] instead of $ ... $ / $$ ... $$. Same thing.
export function normalizeMath(text) {
  return String(text)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => `$${m.trim()}$`)
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => `$$${m.trim()}$$`);
}

export default function RichText({ text, className = '' }) {
  if (!text) return null;
  const parts = fixNewlines(text).split(/```[a-zA-Z+#]*\n?([\s\S]*?)```/g);
  return (
    <div className={className}>
      {parts.map((part, i) => (
        i % 2 === 1
          ? <pre key={i} className="my-3 overflow-x-auto rounded-lg bg-black/40 p-3 text-xs leading-relaxed text-slate-200"><code>{part.replace(/\n$/, '')}</code></pre>
          : normalizeMath(part).split(/\n{2,}/).filter((p) => p.trim()).map((block, j) => <Block key={`${i}-${j}`} block={block} />)
      ))}
    </div>
  );
}

// A paragraph can hold a display equation in the middle of it ("... is lost.\n$$ CPR = ... $$\nwhere ρ is ..."),
// so equations are cut out first and the text around them is rendered as ordinary paragraphs.
const isDisplay = (p) => p.length > 4 && p.startsWith('$$') && p.endsWith('$$');

function Block({ block }) {
  const pieces = block.split(/(\$\$[\s\S]+?\$\$)/g).filter((p) => p.trim());
  if (pieces.some(isDisplay)) {
    return pieces.map((p, i) => (isDisplay(p)
      ? <Formula key={i} tex={p.slice(2, -2).trim()} display />
      : <TextBlock key={i} block={p} />));
  }
  return <TextBlock block={block} />;
}

function TextBlock({ block }) {
  const lines = block.split('\n').filter((l) => l.trim());
  if (lines.length && lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
    return (
      <ul className="my-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-300">
        {lines.map((l, k) => <li key={k}>{inline(l.replace(/^\s*[-*•]\s+/, ''))}</li>)}
      </ul>
    );
  }
  return <p className="my-2 whitespace-pre-line text-sm leading-relaxed text-slate-300">{inline(block)}</p>;
}

export function Inline({ text }) {
  return <>{inline(normalizeMath(fixNewlines(text || '')))}</>;
}

// Inline maths follows the usual rule that keeps ordinary dollar amounts out of it:
// the opening $ is not followed by a space, the closing $ is not preceded by one
// and is not followed by a digit.
const INLINE_TOKENS = /(`[^`]+`|\*\*[^*]+\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*|\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d))/g;

function inline(text) {
  return text.split(INLINE_TOKENS).map((seg, i) => {
    if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
      return <code key={i} className="rounded bg-white/10 px-1 py-0.5 text-[12px] text-indigo-200">{seg.slice(1, -1)}</code>;
    }
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return <strong key={i} className="font-semibold text-white">{seg.slice(2, -2)}</strong>;
    }
    if (seg.length > 2 && seg.startsWith('*') && seg.endsWith('*') && !seg.startsWith('**')) {
      return <em key={i} className="italic text-slate-100">{seg.slice(1, -1)}</em>;
    }
    if (seg.length > 2 && seg.startsWith('$') && seg.endsWith('$')) {
      return <Formula key={i} tex={seg.slice(1, -1)} display={false} />;
    }
    return seg;
  });
}
