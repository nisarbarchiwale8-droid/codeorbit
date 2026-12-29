import { useEffect, useMemo, useState } from 'react';
import PathLayout from '../path/PathLayout.jsx';

// Step-by-step pictures of the data structures and algorithms first- and second-year students meet:
// sorting, binary search, stacks and queues, and binary search trees. Every step has a plain-English
// caption, and the student controls the pace.

const ROOT = { to: '/learn', label: 'Practice' };
const randomArray = (n = 8) => Array.from({ length: n }, () => 5 + Math.floor(Math.random() * 90));

// ---- sorting steps --------------------------------------------------------------------------------

function bubble(a) {
  const arr = [...a]; const n = arr.length; const done = new Set();
  const steps = [{ arr: [...arr], hl: [], done: [], note: 'Bubble sort: walk along the list, comparing neighbours. If the left one is bigger, swap them.' }];
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < n - 1 - i; j++) {
      steps.push({ arr: [...arr], hl: [j, j + 1], kind: 'compare', done: [...done], note: `Compare ${arr[j]} and ${arr[j + 1]}.` });
      if (arr[j] > arr[j + 1]) {
        [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
        steps.push({ arr: [...arr], hl: [j, j + 1], kind: 'swap', done: [...done], note: `${arr[j + 1]} is bigger, so swap — the bigger one bubbles right.` });
      }
    }
    done.add(n - 1 - i);
    steps.push({ arr: [...arr], hl: [], done: [...done], note: `Pass ${i + 1} done: ${arr[n - 1 - i]} is now in its final place.` });
  }
  steps.push({ arr: [...arr], hl: [], done: arr.map((_, k) => k), note: 'Sorted! Bubble sort takes about n² comparisons.' });
  return steps;
}

function selection(a) {
  const arr = [...a]; const n = arr.length; const done = [];
  const steps = [{ arr: [...arr], hl: [], done: [], note: 'Selection sort: find the smallest value in the unsorted part and move it to the front.' }];
  for (let i = 0; i < n - 1; i++) {
    let min = i;
    for (let j = i + 1; j < n; j++) {
      steps.push({ arr: [...arr], hl: [min, j], kind: 'compare', done: [...done], note: `Smallest so far is ${arr[min]}. Check ${arr[j]}.` });
      if (arr[j] < arr[min]) { min = j; steps.push({ arr: [...arr], hl: [min], kind: 'compare', done: [...done], note: `${arr[min]} is smaller — remember it.` }); }
    }
    if (min !== i) {
      [arr[i], arr[min]] = [arr[min], arr[i]];
      steps.push({ arr: [...arr], hl: [i, min], kind: 'swap', done: [...done], note: `Swap ${arr[i]} into position ${i + 1}.` });
    }
    done.push(i);
    steps.push({ arr: [...arr], hl: [], done: [...done], note: `${arr[i]} is in its final place.` });
  }
  steps.push({ arr: [...arr], hl: [], done: arr.map((_, k) => k), note: 'Sorted! Selection sort always does about n²/2 comparisons.' });
  return steps;
}

function insertion(a) {
  const arr = [...a]; const n = arr.length;
  const steps = [{ arr: [...arr], hl: [], done: [0], note: 'Insertion sort: take the next value and slide it left into its place among the sorted ones — like sorting cards in your hand.' }];
  for (let i = 1; i < n; i++) {
    let j = i;
    steps.push({ arr: [...arr], hl: [j], kind: 'compare', done: [...Array(i).keys()], note: `Pick up ${arr[j]}.` });
    while (j > 0 && arr[j - 1] > arr[j]) {
      [arr[j - 1], arr[j]] = [arr[j], arr[j - 1]];
      steps.push({ arr: [...arr], hl: [j - 1, j], kind: 'swap', done: [...Array(i).keys()], note: `${arr[j]} is bigger than ${arr[j - 1]}, so ${arr[j - 1]} moves left.` });
      j--;
    }
    steps.push({ arr: [...arr], hl: [j], done: [...Array(i + 1).keys()], note: `${arr[j]} is in place among the first ${i + 1}.` });
  }
  steps.push({ arr: [...arr], hl: [], done: arr.map((_, k) => k), note: 'Sorted! Insertion sort is fast when the list is almost sorted.' });
  return steps;
}

function binarySearch(arr, target) {
  const steps = [{ arr, lo: 0, hi: arr.length - 1, mid: null, note: `Binary search for ${target}: the list is sorted, so look in the middle and throw away the half that can't contain it.` }];
  let lo = 0, hi = arr.length - 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (arr[mid] === target) { steps.push({ arr, lo, hi, mid, found: mid, note: `Middle is ${arr[mid]} — found it at position ${mid + 1} in ${steps.length} step${steps.length === 1 ? '' : 's'}.` }); return steps; }
    if (arr[mid] < target) {
      steps.push({ arr, lo, hi, mid, note: `Middle is ${arr[mid]}, smaller than ${target}, so ${target} must be on the right. Ignore the left half.` });
      lo = mid + 1;
    } else {
      steps.push({ arr, lo, hi, mid, note: `Middle is ${arr[mid]}, bigger than ${target}, so ${target} must be on the left. Ignore the right half.` });
      hi = mid - 1;
    }
  }
  steps.push({ arr, lo, hi, mid: null, note: `Nothing left to check — ${target} is not in the list.` });
  return steps;
}

// ---- shared step player -------------------------------------------------------------------------------------

function usePlayer(steps) {
  const [k, setK] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(700);
  useEffect(() => { setK(0); setPlaying(false); }, [steps]);
  useEffect(() => {
    if (!playing) return undefined;
    if (k >= steps.length - 1) { setPlaying(false); return undefined; }
    const t = setTimeout(() => setK((x) => x + 1), speed);
    return () => clearTimeout(t);
  }, [playing, k, steps, speed]);
  return { k, setK, playing, setPlaying, speed, setSpeed, step: steps[Math.min(k, steps.length - 1)] };
}

function Controls({ p, total, extra }) {
  const b = 'rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 disabled:opacity-30';
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <button className={b} onClick={() => p.setK(0)} disabled={p.k === 0}>⏮</button>
      <button className={b} onClick={() => p.setK(Math.max(0, p.k - 1))} disabled={p.k === 0}>◀ Step</button>
      <button className="rounded-lg bg-indigo-500 px-4 py-1.5 text-sm font-semibold hover:bg-indigo-400" onClick={() => p.setPlaying(!p.playing)}>{p.playing ? '⏸ Pause' : '▶ Play'}</button>
      <button className={b} onClick={() => p.setK(Math.min(total - 1, p.k + 1))} disabled={p.k >= total - 1}>Step ▶</button>
      <label className="ml-2 flex items-center gap-2 text-xs text-slate-400">Speed
        <input type="range" min={150} max={1500} step={50} value={1650 - p.speed} onChange={(e) => p.setSpeed(1650 - Number(e.target.value))} />
      </label>
      <span className="text-xs text-slate-500">step {p.k + 1}/{total}</span>
      {extra}
    </div>
  );
}

function Caption({ children }) {
  return <p className="mt-4 min-h-[3rem] rounded-xl bg-white/5 px-4 py-3 text-base text-slate-100">{children}</p>;
}

// ---- panels --------------------------------------------------------------------------------------------

function Sorting() {
  const [algo, setAlgo] = useState('bubble');
  const [data, setData] = useState(() => randomArray());
  const steps = useMemo(() => ({ bubble, selection, insertion }[algo](data)), [algo, data]);
  const p = usePlayer(steps);
  const max = Math.max(...data);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {[['bubble', 'Bubble'], ['selection', 'Selection'], ['insertion', 'Insertion']].map(([id, label]) => (
          <button key={id} onClick={() => setAlgo(id)} className={`rounded-lg px-3 py-1.5 text-sm ${algo === id ? 'bg-sky-500 text-slate-950' : 'bg-white/10 hover:bg-white/20'}`}>{label} sort</button>
        ))}
      </div>
      <div className="mt-6 flex h-56 gap-2 rounded-2xl border border-white/10 bg-black/20 p-4">
        {p.step.arr.map((v, i) => {
          const active = p.step.hl.includes(i);
          const color = p.step.done.includes(i) ? 'bg-emerald-400' : active ? (p.step.kind === 'swap' ? 'bg-rose-400' : 'bg-amber-300') : 'bg-indigo-400/70';
          return (
            <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-xs text-slate-300">{v}</span>
              <div className={`w-full rounded-t-md transition-all duration-300 ${color}`} style={{ height: `${(v / max) * 85}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-4 text-[11px] text-slate-400">
        <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-300" />comparing</span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-rose-400" />swapping</span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-400" />in final place</span>
      </div>
      <Caption>{p.step.note}</Caption>
      <Controls p={p} total={steps.length} extra={<button className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" onClick={() => setData(randomArray())}>🔀 New numbers</button>} />
    </div>
  );
}

function Search() {
  const arr = useMemo(() => [3, 8, 12, 17, 21, 26, 30, 34, 41, 47, 52, 58, 63, 70, 77, 85], []);
  const [target, setTarget] = useState(47);
  const steps = useMemo(() => binarySearch(arr, target), [arr, target]);
  const p = usePlayer(steps);
  const s = p.step;
  return (
    <div>
      <label className="flex items-center gap-2 text-sm text-slate-300">Look for
        <input type="number" value={target} onChange={(e) => setTarget(Number(e.target.value))} className="w-24 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-white" />
      </label>
      <div className="mt-6 grid grid-cols-8 gap-1.5 sm:grid-cols-16">
        {s.arr.map((v, i) => {
          const out = i < s.lo || i > s.hi;
          const cls = s.found === i ? 'bg-emerald-400 text-slate-950' : s.mid === i ? 'bg-amber-300 text-slate-950' : out ? 'bg-white/5 text-slate-600' : 'bg-indigo-500/40 text-white';
          return (
            <div key={i} className={`rounded-lg py-2 text-center text-sm font-semibold transition ${cls}`}>
              {v}
              <div className="text-[9px] font-normal opacity-70">{i === s.lo && !out ? 'low' : ''}{i === s.hi && !out ? (i === s.lo ? '/high' : 'high') : ''}</div>
            </div>
          );
        })}
      </div>
      <Caption>{s.note}</Caption>
      <Controls p={p} total={steps.length} />
      <p className="mt-3 text-xs text-slate-500">16 values need at most 5 looks — each look halves what is left. A plain left-to-right search could need 16.</p>
    </div>
  );
}

function StackQueue() {
  const [stack, setStack] = useState([12, 7]);
  const [queue, setQueue] = useState([4, 9]);
  const [value, setValue] = useState(20);
  const [note, setNote] = useState('A stack is Last In, First Out (like a pile of plates). A queue is First In, First Out (like a line at the canteen).');
  const box = 'flex h-11 items-center justify-center rounded-lg text-sm font-semibold';
  return (
    <div>
      <label className="flex items-center gap-2 text-sm text-slate-300">Value
        <input type="number" value={value} onChange={(e) => setValue(Number(e.target.value))} className="w-24 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-white" />
      </label>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
          <div className="text-sm font-semibold text-white">Stack</div>
          <div className="mt-3 flex min-h-[15rem] flex-col-reverse gap-1.5">
            {stack.map((v, i) => <div key={`${i}-${v}`} className={`${box} rise-in ${i === stack.length - 1 ? 'bg-fuchsia-400 text-slate-950' : 'bg-fuchsia-500/30'}`}>{v}{i === stack.length - 1 ? '  ← top' : ''}</div>)}
          </div>
          <div className="mt-3 flex gap-2">
            <button disabled={stack.length >= 6} onClick={() => { setStack([...stack, value]); setNote(`push(${value}): ${value} goes on top. It will be the first one out.`); setValue(value + 3); }} className="rounded-lg bg-fuchsia-500 px-3 py-1.5 text-sm font-semibold text-slate-950 disabled:opacity-30">push</button>
            <button disabled={!stack.length} onClick={() => { const top = stack[stack.length - 1]; setStack(stack.slice(0, -1)); setNote(`pop() returns ${top} — the last one pushed comes out first.`); }} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm disabled:opacity-30">pop</button>
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
          <div className="text-sm font-semibold text-white">Queue</div>
          <div className="mt-3 flex min-h-[3rem] items-center gap-1.5">
            <span className="text-[10px] text-slate-500">front →</span>
            {queue.map((v, i) => <div key={`${i}-${v}`} className={`${box} rise-in w-12 ${i === 0 ? 'bg-cyan-300 text-slate-950' : 'bg-cyan-500/30'}`}>{v}</div>)}
            <span className="text-[10px] text-slate-500">← rear</span>
          </div>
          <div className="mt-3 flex gap-2">
            <button disabled={queue.length >= 6} onClick={() => { setQueue([...queue, value]); setNote(`enqueue(${value}): ${value} joins at the rear and waits its turn.`); setValue(value + 3); }} className="rounded-lg bg-cyan-400 px-3 py-1.5 text-sm font-semibold text-slate-950 disabled:opacity-30">enqueue</button>
            <button disabled={!queue.length} onClick={() => { setNote(`dequeue() returns ${queue[0]} — the one waiting longest leaves first.`); setQueue(queue.slice(1)); }} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm disabled:opacity-30">dequeue</button>
          </div>
        </div>
      </div>
      <Caption>{note}</Caption>
    </div>
  );
}

function insertBst(node, v, path = []) {
  if (!node) return { node: { v, l: null, r: null }, path };
  if (v === node.v) return { node, path: [...path, node.v], dup: true };
  if (v < node.v) { const r = insertBst(node.l, v, [...path, node.v]); return { ...r, node: { ...node, l: r.node } }; }
  const r = insertBst(node.r, v, [...path, node.v]);
  return { ...r, node: { ...node, r: r.node } };
}

function layout(root) {
  const nodes = []; const edges = []; let x = 0; let depth = 0;
  (function walk(n, d, parent) {
    if (!n) return;
    walk(n.l, d + 1, n);
    const me = { v: n.v, x: x++, d };
    nodes.push(me); depth = Math.max(depth, d);
    if (parent) edges.push([parent.v, n.v]);
    walk(n.r, d + 1, n);
  }(root, 0, null));
  return { nodes, edges, width: x, depth };
}

function order(root, kind) {
  const out = [];
  (function walk(n) {
    if (!n) return;
    if (kind === 'pre') out.push(n.v);
    walk(n.l);
    if (kind === 'in') out.push(n.v);
    walk(n.r);
    if (kind === 'post') out.push(n.v);
  }(root));
  return out;
}

function Bst() {
  const [root, setRoot] = useState(() => [50, 30, 70, 20, 40, 60, 80].reduce((r, v) => insertBst(r, v).node, null));
  const [value, setValue] = useState(45);
  const [note, setNote] = useState('In a binary search tree, everything in the left subtree is smaller and everything in the right subtree is bigger.');
  const [lit, setLit] = useState([]);
  const L = useMemo(() => layout(root), [root]);
  const pos = useMemo(() => Object.fromEntries(L.nodes.map((n) => [n.v, n])), [L]);
  const W = Math.max(1, L.width), H = L.depth + 1;
  const sx = (x) => ((x + 0.5) / W) * 100, sy = (d) => 12 + d * (76 / Math.max(1, H - 1 || 1));

  function insert() {
    const r = insertBst(root, value);
    if (r.dup) { setNote(`${value} is already in the tree.`); return; }
    setRoot(r.node); setLit([...r.path, value]);
    setNote(r.path.length ? `insert(${value}): ${r.path.map((p) => `${value} ${value < p ? '<' : '>'} ${p} → go ${value < p ? 'left' : 'right'}`).join(', ')}, then place it.` : `${value} becomes the root.`);
    setValue(Math.floor(Math.random() * 99) + 1);
  }
  function traverse(kind) {
    const seq = order(root, kind);
    setLit(seq);
    setNote(`${{ in: 'In-order (left, root, right)', pre: 'Pre-order (root, left, right)', post: 'Post-order (left, right, root)' }[kind]}: ${seq.join(', ')}${kind === 'in' ? ' — in-order on a BST always gives sorted order.' : ''}`);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="number" value={value} onChange={(e) => setValue(Number(e.target.value))} className="w-24 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-white" />
        <button onClick={insert} disabled={L.nodes.length >= 15} className="rounded-lg bg-emerald-400 px-3 py-1.5 text-sm font-semibold text-slate-950 disabled:opacity-30">insert</button>
        {[['in', 'In-order'], ['pre', 'Pre-order'], ['post', 'Post-order']].map(([k, label]) => (
          <button key={k} onClick={() => traverse(k)} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">{label}</button>
        ))}
        <button onClick={() => { setRoot(null); setLit([]); setNote('Empty tree. Insert a value to make the root.'); }} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">clear</button>
      </div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-6 h-72 w-full rounded-2xl border border-white/10 bg-black/20">
        {L.edges.map(([a, b]) => <line key={`${a}-${b}`} x1={sx(pos[a].x)} y1={sy(pos[a].d)} x2={sx(pos[b].x)} y2={sy(pos[b].d)} stroke="rgba(255,255,255,0.25)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />)}
      </svg>
      <div className="relative -mt-72 h-72">
        {L.nodes.map((n) => (
          <div key={n.v} style={{ left: `${sx(n.x)}%`, top: `${sy(n.d)}%` }}
            className={`absolute flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-sm font-bold transition ${lit.includes(n.v) ? 'bg-amber-300 text-slate-950' : 'bg-emerald-500/80 text-slate-950'}`}>
            {n.v}
          </div>
        ))}
      </div>
      <Caption>{note}</Caption>
    </div>
  );
}

const PANELS = [['sort', 'Sorting', Sorting], ['search', 'Binary search', Search], ['stack', 'Stack & queue', StackQueue], ['bst', 'Binary search tree', Bst]];

export default function Visualizer() {
  const [tab, setTab] = useState('sort');
  const Panel = PANELS.find((p) => p[0] === tab)[2];
  return (
    <PathLayout root={ROOT} crumbs={[{ label: 'Visualiser' }]} wide>
      <h1 className="text-2xl font-bold text-white">Visualiser</h1>
      <p className="mt-1 text-sm text-slate-400">See how it works, one step at a time. Play it, pause it, or step through at your own pace.</p>
      <div className="mt-6 flex flex-wrap gap-1 border-b border-white/10">
        {PANELS.map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === id ? 'border-sky-400 text-white' : 'border-transparent text-slate-400 hover:text-white'}`}>{label}</button>
        ))}
      </div>
      <div className="mt-6"><Panel /></div>
    </PathLayout>
  );
}
