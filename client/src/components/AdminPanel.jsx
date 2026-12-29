import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import ContributionHeatmap from './ContributionHeatmap.jsx';
import ReplayViewer from './ReplayViewer.jsx';
import TerminalPanel from './TerminalPanel.jsx';

const LANGUAGES = ['javascript', 'typescript', 'python', 'java', 'c', 'cpp', 'csharp', 'go', 'rust', 'php', 'ruby', 'html', 'css', 'sql', 'markdown', 'plaintext'];
const MAX_TEST_CASES = 10;
const MAX_BREAKOUT_GROUPS = 8;

const HOSTING_ERROR_MESSAGES = {
  forbidden: 'Only the room administrator can manage app hosting.',
  unsupported_project: 'This project needs a package.json (Node app), an index.html (static site), or a custom run command below.',
  no_ports_available: 'No hosting slots are available right now — try again shortly.',
  already_running: 'An app is already hosted for this room — stop it first.',
  disabled: 'Live App Hosting is turned off on this server, because it would run code directly on the server.'
};

const SUMMARY_ERROR_MESSAGES = {
  forbidden: 'AI Copilot is off for this room, or you lack permission to use it.',
  not_configured: 'AI Copilot is not configured on this server.',
  rate_limited: 'Summaries are rate-limited — try again in a moment.',
  upstream_error: 'The AI service returned an error generating the summary.'
};

// Governance surface: every action here is re-validated on the server against the
// caller's current role, never trusted because this panel is even visible (FR-18).
export default function AdminPanel({ room, roomId, emit, on, onClose, roster, onOpenFile }) {
  const [tab, setTab] = useState('settings');
  const [audit, setAudit] = useState([]);
  const [stats, setStats] = useState(null);
  const [contributions, setContributions] = useState([]);
  const [snapshots, setSnapshots] = useState([]);
  const [snapshotName, setSnapshotName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [hosting, setHosting] = useState({ status: 'stopped' });
  const [hostBusy, setHostBusy] = useState(false);
  const [installCommand, setInstallCommand] = useState('');
  const [startCommand, setStartCommand] = useState('');
  const [summaries, setSummaries] = useState([]);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [draftTestCases, setDraftTestCases] = useState(room.testCases || []);
  const [testCasesBusy, setTestCasesBusy] = useState(false);
  const [draftGroups, setDraftGroups] = useState([]);
  const [breakoutBusy, setBreakoutBusy] = useState(false);
  const [learnLanguages, setLearnLanguages] = useState([]);
  const [learnDraftLanguage, setLearnDraftLanguage] = useState(room.learningMode?.language || '');
  const [learnBusy, setLearnBusy] = useState(false);
  const [classProgress, setClassProgress] = useState(null);

  useEffect(() => {
    if (tab === 'audit') api.getAudit(roomId).then((d) => setAudit(d.entries)).catch(() => {});
    if (tab === 'stats') {
      api.getStats(roomId).then(setStats).catch(() => {});
      api.getContributions(roomId).then((d) => setContributions(d.contributions)).catch(() => {});
    }
    if (tab === 'snapshots') api.listSnapshots(roomId).then((d) => setSnapshots(d.snapshots)).catch(() => {});
    if (tab === 'hosting') emit('appHost:status', {}, (res) => {
      if (!res?.ok) return;
      setHosting(res);
      if (res.customCommand) {
        setStartCommand(res.customCommand.start || '');
        setInstallCommand(res.customCommand.install || '');
      }
    });
    if (tab === 'summary') api.listSummaries(roomId).then((d) => setSummaries(d.summaries)).catch(() => {});
    if (tab === 'tests') setDraftTestCases(room.testCases || []);
    if (tab === 'breakout' && !room.breakout?.active) setDraftGroups([]);
    if (tab === 'learning') {
      emit('learning:listLanguages', {}, (res) => {
        if (!res?.ok) return;
        setLearnLanguages(res.languages);
        setLearnDraftLanguage((prev) => prev || room.learningMode?.language || res.languages[0]?.language || '');
      });
      loadClassProgress();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, roomId, emit]);

  // Only meaningful while Learning Mode is on — the server answers not_enabled
  // otherwise, which just leaves the table empty rather than erroring.
  function loadClassProgress() {
    emit('admin:learningClassProgress', {}, (res) => setClassProgress(res?.ok ? res : null));
  }

  function setLearningMode(enabled, language) {
    setLearnBusy(true);
    emit('admin:setLearningMode', { enabled, language }, (res) => {
      setLearnBusy(false);
      if (!res?.ok) { flash(res?.message || 'Could not change Learning Mode.'); return; }
      flash(enabled ? `Learning Mode on — ${language}` : 'Learning Mode off');
      if (enabled) loadClassProgress(); else setClassProgress(null);
    });
  }

  function addGroup() {
    setDraftGroups((prev) => [...prev, { name: `Group ${prev.length + 1}`, memberUserIds: [] }]);
  }

  function updateGroupName(i, name) {
    setDraftGroups((prev) => prev.map((g, idx) => (idx === i ? { ...g, name } : g)));
  }

  function toggleGroupMember(i, userId) {
    setDraftGroups((prev) => prev.map((g, idx) => {
      if (idx !== i) return g;
      const has = g.memberUserIds.includes(userId);
      return { ...g, memberUserIds: has ? g.memberUserIds.filter((id) => id !== userId) : [...g.memberUserIds, userId] };
    }));
  }

  function removeGroup(i) {
    setDraftGroups((prev) => prev.filter((_, idx) => idx !== i));
  }

  function startBreakout() {
    setBreakoutBusy(true);
    emit('admin:breakout:start', { groups: draftGroups }, (res) => {
      setBreakoutBusy(false);
      if (!res?.ok) return flash('Could not start breakout — check each group has a name.');
      flash('Breakout started');
    });
  }

  function endBreakout() {
    setBreakoutBusy(true);
    emit('admin:breakout:end', {}, () => { setBreakoutBusy(false); flash('Breakout ended — everyone has full access again'); });
  }

  function addTestCase() {
    setDraftTestCases((prev) => [...prev, { id: `draft-${Date.now()}`, description: '', input: '', expected: '' }]);
  }

  function updateTestCase(id, patch) {
    setDraftTestCases((prev) => prev.map((tc) => (tc.id === id ? { ...tc, ...patch } : tc)));
  }

  function removeTestCase(id) {
    setDraftTestCases((prev) => prev.filter((tc) => tc.id !== id));
  }

  function saveTestCases() {
    setTestCasesBusy(true);
    emit('admin:setTestCases', { testCases: draftTestCases }, (res) => {
      setTestCasesBusy(false);
      if (!res?.ok) return flash('Could not save test cases.');
      setDraftTestCases(res.testCases);
      flash('Test cases saved');
    });
  }

  useEffect(() => {
    const off = on('apphost:statusChanged', (status) => setHosting(status));
    return off;
  }, [on]);

  useEffect(() => {
    const off = on('room:summaryGenerated', (record) => setSummaries((prev) => [record, ...prev]));
    return off;
  }, [on]);

  function generateSummary() {
    setSummaryBusy(true);
    emit('ai:summary:generate', {}, (res) => {
      setSummaryBusy(false);
      if (!res?.ok) return flash(SUMMARY_ERROR_MESSAGES[res?.error] || 'Could not generate a summary.');
      flash('Summary generated');
    });
  }

  function startHosting() {
    setHostBusy(true);
    emit('admin:appHost:start', { installCommand, startCommand }, (res) => {
      setHostBusy(false);
      if (!res?.ok) return flash(HOSTING_ERROR_MESSAGES[res?.error] || 'Could not start the app.');
      flash('App starting…');
    });
  }

  function stopHosting() {
    setHostBusy(true);
    emit('admin:appHost:stop', {}, () => { setHostBusy(false); flash('App stopped'); });
  }

  function clearCustomCommand() {
    emit('admin:appHost:clearCustomCommand', {}, (res) => {
      setInstallCommand('');
      setStartCommand('');
      if (res?.ok) setHosting(res);
      flash('Reverted to auto-detect');
    });
  }

  function flash(text) { setMessage(text); setTimeout(() => setMessage(''), 2500); }

  function toggleLock() {
    emit('admin:lockDocument', { locked: !room.docLocked }, () => flash(room.docLocked ? 'Document unlocked' : 'Document locked'));
  }

  function changeLanguage(language) {
    emit('admin:setLanguage', { language }, () => flash(`Language set to ${language}`));
  }

  function toggleAi() {
    emit('admin:setAiPolicy', {
      enabled: !room.aiPolicy?.enabled, allowedUserIds: room.aiPolicy?.allowedUserIds ?? null, autoApply: room.aiPolicy?.autoApply
    }, () => flash(room.aiPolicy?.enabled ? 'AI Copilot disabled for this room' : 'AI Copilot enabled for this room'));
  }

  function toggleAutoApply() {
    emit('admin:setAiPolicy', {
      enabled: room.aiPolicy?.enabled, allowedUserIds: room.aiPolicy?.allowedUserIds ?? null, autoApply: !room.aiPolicy?.autoApply
    }, () => flash(room.aiPolicy?.autoApply ? 'AI edits now require acceptance' : 'AI edits now apply directly'));
  }

  async function saveSnapshot() {
    setBusy(true);
    try {
      await api.saveSnapshot(roomId, snapshotName || undefined);
      setSnapshotName('');
      const d = await api.listSnapshots(roomId);
      setSnapshots(d.snapshots);
      flash('Snapshot saved');
    } finally {
      setBusy(false);
    }
  }

  function closeRoom() {
    if (!confirm('Close this room for everyone? Participants will be disconnected and no one may rejoin.')) return;
    emit('admin:closeRoom', {});
  }

  function copyInvite() {
    navigator.clipboard?.writeText(`${window.location.origin}/dashboard?join=${room.code}`);
    flash('Invite link copied');
  }

  return (
    <div className="flex h-full w-80 flex-col border-l border-white/10 bg-slate-900">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h2 className="text-sm font-semibold text-white">Administration</h2>
        <button onClick={onClose} className="text-slate-500 hover:text-white">✕</button>
      </div>

      <div className="flex flex-wrap gap-y-1 border-b border-white/10 text-xs">
        {['settings', 'learning', 'snapshots', 'hosting', 'audit', 'stats', 'replay', 'summary', 'tests', 'breakout', 'terminal'].map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`min-w-[64px] flex-1 basis-1/4 py-2 capitalize ${tab === t ? 'border-b-2 border-indigo-400 text-white' : 'text-slate-500 hover:text-slate-300'}`}>
            {t}
          </button>
        ))}
      </div>

      {message && <div className="bg-emerald-500/10 px-4 py-1.5 text-xs text-emerald-300">{message}</div>}

      <div className="flex-1 overflow-y-auto p-4 text-sm">
        {tab === 'settings' && (
          <div className="space-y-5">
            <div>
              <label className="mb-1 block text-xs uppercase tracking-wide text-slate-500">Room code</label>
              <div className="flex items-center gap-2">
                <code className="rounded bg-white/5 px-2 py-1 text-xs tracking-wider text-slate-200">{room.code}</code>
                <button onClick={copyInvite} className="text-xs text-indigo-300 hover:text-indigo-200">Copy invite link</button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs uppercase tracking-wide text-slate-500">Default language for new files</label>
              <select value={room.language} onChange={(e) => changeLanguage(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm">
                {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>

            <ToggleRow
              label="Lock document" description="Suspend editing for everyone except administrators."
              checked={room.docLocked} onChange={toggleLock}
            />
            <ToggleRow
              label="AI Copilot enabled" description="Turn AI assistance on or off for the whole room."
              checked={Boolean(room.aiPolicy?.enabled)} onChange={toggleAi}
            />
            <ToggleRow
              label="AI edits apply automatically" description="Off: AI file changes need an editor to accept them. On: they land immediately for everyone."
              checked={Boolean(room.aiPolicy?.autoApply)} onChange={toggleAutoApply}
            />

            <div className="border-t border-white/10 pt-4">
              <button onClick={closeRoom} className="w-full rounded-lg bg-rose-500/90 py-2 text-sm font-medium hover:bg-rose-400">
                Close room permanently
              </button>
            </div>
          </div>
        )}

        {tab === 'snapshots' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input value={snapshotName} onChange={(e) => setSnapshotName(e.target.value)} placeholder="Snapshot name"
                className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs" />
              <button onClick={saveSnapshot} disabled={busy} className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium hover:bg-indigo-400 disabled:opacity-50">
                Save
              </button>
            </div>
            <ul className="space-y-1">
              {snapshots.map((s) => (
                <li key={s.id} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs">
                  <span className="truncate">{s.name}</span>
                  <span className="text-slate-500">{new Date(s.createdAt).toLocaleString()}</span>
                </li>
              ))}
              {snapshots.length === 0 && <p className="text-xs text-slate-500">No snapshots yet.</p>}
            </ul>
          </div>
        )}

        {tab === 'hosting' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              ⚠️ This runs the project's code as a real process on this server, with no container/VM sandbox
              — unlike the Run button (Piston). Only host projects you trust. Not for production, multi-tenant use.
            </div>

            <div className="rounded-lg bg-white/5 px-3 py-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Status</span>
                <span className={
                  hosting.status === 'running' ? 'text-emerald-400' :
                  hosting.status === 'crashed' ? 'text-rose-400' :
                  hosting.status === 'installing' ? 'text-amber-400' : 'text-slate-500'
                }>
                  {hosting.status}
                </span>
              </div>
              {hosting.kind && <div className="mt-1 flex justify-between"><span className="text-slate-400">Kind</span><span>{hosting.kind}</span></div>}
              {hosting.status === 'running' && hosting.url && (
                <div className="mt-1 flex justify-between">
                  <span className="text-slate-400">URL</span>
                  <a href={hosting.url} target="_blank" rel="noreferrer" className="text-indigo-300 hover:text-indigo-200">{hosting.url} ↗</a>
                </div>
              )}
            </div>

            {(hosting.status === 'stopped' || hosting.status === 'crashed') && (
              <div className="space-y-2 rounded-lg bg-white/5 px-3 py-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wide text-slate-500">Custom run command</span>
                  {(installCommand || startCommand) && (
                    <button onClick={clearCustomCommand} className="text-[11px] text-slate-400 hover:text-slate-200">
                      Clear (use auto-detect)
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Leave blank to auto-detect Node (package.json) or static (index.html). Set a start command to run
                  anything else — Python, Java, Go, etc. Runs in this project's own materialized directory; your app
                  should bind to the <code className="text-slate-400">PORT</code> env var.
                </p>
                <input
                  value={installCommand}
                  onChange={(e) => setInstallCommand(e.target.value)}
                  placeholder="Install command (optional) — e.g. pip install -r requirements.txt"
                  className="w-full rounded-lg bg-slate-950/60 px-2 py-1.5 text-xs outline-none placeholder:text-slate-600 focus:ring-1 focus:ring-indigo-400"
                />
                <input
                  value={startCommand}
                  onChange={(e) => setStartCommand(e.target.value)}
                  placeholder="Start command — e.g. python app.py"
                  className="w-full rounded-lg bg-slate-950/60 px-2 py-1.5 text-xs outline-none placeholder:text-slate-600 focus:ring-1 focus:ring-indigo-400"
                />
              </div>
            )}

            {hosting.status === 'stopped' || hosting.status === 'crashed' ? (
              <button onClick={startHosting} disabled={hostBusy} className="w-full rounded-lg bg-emerald-500/90 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50">
                {hostBusy ? 'Starting…' : 'Start hosting this project'}
              </button>
            ) : (
              <button onClick={stopHosting} disabled={hostBusy} className="w-full rounded-lg bg-rose-500/90 py-2 text-sm font-medium hover:bg-rose-400 disabled:opacity-50">
                {hostBusy ? 'Stopping…' : 'Stop hosting'}
              </button>
            )}

            {hosting.logs && hosting.logs.length > 0 && (
              <div>
                <div className="mb-1 text-[11px] uppercase tracking-wide text-slate-500">Boot log</div>
                <pre className="max-h-40 overflow-y-auto rounded-lg bg-slate-950/80 p-2 text-[10px] leading-relaxed">
                  {hosting.logs.map((l, i) => (
                    <div key={i} className={l.stream === 'stderr' ? 'text-rose-300' : l.stream === 'system' ? 'text-slate-500' : 'text-slate-300'}>
                      {l.line}
                    </div>
                  ))}
                </pre>
              </div>
            )}
          </div>
        )}

        {tab === 'audit' && (
          <ul className="space-y-1.5">
            {audit.map((e) => (
              <li key={e.id} className="rounded-lg bg-white/5 px-3 py-2 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span className="font-medium">{e.action.replace(/_/g, ' ')}</span>
                  <span className="text-slate-500">{new Date(e.at).toLocaleTimeString()}</span>
                </div>
                <div className="mt-0.5 text-slate-500">
                  {e.actorName}{e.targetName ? ` → ${e.targetName}` : ''}{e.detail ? ` (${e.detail})` : ''}
                </div>
              </li>
            ))}
            {audit.length === 0 && <p className="text-xs text-slate-500">No administrative actions recorded yet.</p>}
          </ul>
        )}

        {tab === 'stats' && stats && (
          <div className="space-y-3 text-xs">
            <StatRow label="Connected now" value={stats.connectedCount} />
            <StatRow label="Total participants" value={stats.participantCount} />
            <StatRow label="Session duration" value={`${Math.round(stats.sessionDurationMs / 60000)} min`} />
            <StatRow label="AI requests" value={stats.ai.requests} />
            <StatRow label="AI accepted" value={stats.ai.accepted} />
            <div>
              <div className="mb-1 text-slate-500">Edits by participant</div>
              {Object.entries(stats.editsByUser).map(([id, n]) => (
                <div key={id} className="flex justify-between rounded bg-white/5 px-2 py-1">
                  <span className="truncate text-slate-400">{roster?.find((p) => p.userId === id)?.name || id}</span><span>{n}</span>
                </div>
              ))}
            </div>

            <div>
              <div className="mb-2 text-slate-500">Contribution heatmap</div>
              <ContributionHeatmap contributions={contributions} roster={roster} />
            </div>
          </div>
        )}

        {tab === 'replay' && <ReplayViewer roomId={roomId} />}

        {tab === 'summary' && (
          <div className="space-y-3">
            <button onClick={generateSummary} disabled={summaryBusy}
              className="w-full rounded-lg bg-indigo-500 py-2 text-sm font-medium hover:bg-indigo-400 disabled:opacity-50">
              {summaryBusy ? 'Generating…' : 'Generate summary'}
            </button>
            <ul className="space-y-2">
              {summaries.map((s) => (
                <li key={s.id} className="rounded-lg bg-white/5 px-3 py-2 text-xs">
                  <div className="mb-1 text-slate-500">{new Date(s.at).toLocaleString()}</div>
                  <div className="whitespace-pre-wrap text-slate-300">{s.summary}</div>
                </li>
              ))}
              {summaries.length === 0 && <p className="text-xs text-slate-500">No summaries generated yet.</p>}
            </ul>
          </div>
        )}

        {tab === 'tests' && (
          <div className="space-y-3">
            <p className="text-[11px] text-slate-500">
              Attach input/expected-output pairs. The room's Run Tests button grades the current project against all of them via Piston.
            </p>
            <div className="space-y-2">
              {draftTestCases.map((tc, i) => (
                <div key={tc.id} className="space-y-1.5 rounded-lg bg-white/5 p-2">
                  <div className="flex items-center justify-between">
                    <input
                      value={tc.description} onChange={(e) => updateTestCase(tc.id, { description: e.target.value })}
                      placeholder={`Test ${i + 1} description`}
                      className="flex-1 rounded border border-white/10 bg-white/5 px-2 py-1 text-xs"
                    />
                    <button onClick={() => removeTestCase(tc.id)} className="ml-2 text-slate-500 hover:text-rose-400">✕</button>
                  </div>
                  <textarea
                    value={tc.input} onChange={(e) => updateTestCase(tc.id, { input: e.target.value })}
                    placeholder="stdin input" rows={2}
                    className="w-full rounded border border-white/10 bg-white/5 px-2 py-1 font-mono text-[11px]"
                  />
                  <textarea
                    value={tc.expected} onChange={(e) => updateTestCase(tc.id, { expected: e.target.value })}
                    placeholder="expected stdout" rows={2}
                    className="w-full rounded border border-white/10 bg-white/5 px-2 py-1 font-mono text-[11px]"
                  />
                </div>
              ))}
              {draftTestCases.length === 0 && <p className="text-xs text-slate-500">No test cases yet.</p>}
            </div>
            <div className="flex gap-2">
              <button
                onClick={addTestCase} disabled={draftTestCases.length >= MAX_TEST_CASES}
                className="flex-1 rounded-lg bg-white/5 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40"
              >
                + Add test case {draftTestCases.length >= MAX_TEST_CASES && `(max ${MAX_TEST_CASES})`}
              </button>
              <button
                onClick={saveTestCases} disabled={testCasesBusy}
                className="flex-1 rounded-lg bg-indigo-500 py-1.5 text-xs font-medium hover:bg-indigo-400 disabled:opacity-50"
              >
                {testCasesBusy ? 'Saving…' : 'Save test cases'}
              </button>
            </div>
          </div>
        )}

        {tab === 'breakout' && !room.breakout?.active && (
          <div className="space-y-3">
            <p className="text-[11px] text-slate-500">
              Split the roster into groups. Each gets its own auto-created exercise file that only its members can edit — everyone stays in this same room/voice channel.
            </p>
            <div className="space-y-2">
              {draftGroups.map((g, i) => (
                <div key={i} className="space-y-1.5 rounded-lg bg-white/5 p-2">
                  <div className="flex items-center justify-between">
                    <input
                      value={g.name} onChange={(e) => updateGroupName(i, e.target.value)}
                      className="flex-1 rounded border border-white/10 bg-white/5 px-2 py-1 text-xs"
                    />
                    <button onClick={() => removeGroup(i)} className="ml-2 text-slate-500 hover:text-rose-400">✕</button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {roster.map((p) => (
                      <button
                        key={p.userId} onClick={() => toggleGroupMember(i, p.userId)}
                        className={`rounded px-2 py-0.5 text-[11px] ${g.memberUserIds.includes(p.userId) ? 'bg-indigo-500 text-white' : 'bg-white/5 text-slate-400 hover:bg-white/10'}`}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {draftGroups.length === 0 && <p className="text-xs text-slate-500">No groups yet.</p>}
            </div>
            <div className="flex gap-2">
              <button
                onClick={addGroup} disabled={draftGroups.length >= MAX_BREAKOUT_GROUPS}
                className="flex-1 rounded-lg bg-white/5 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40"
              >
                + Add group {draftGroups.length >= MAX_BREAKOUT_GROUPS && `(max ${MAX_BREAKOUT_GROUPS})`}
              </button>
              <button
                onClick={startBreakout} disabled={breakoutBusy || draftGroups.length === 0}
                className="flex-1 rounded-lg bg-indigo-500 py-1.5 text-xs font-medium hover:bg-indigo-400 disabled:opacity-50"
              >
                {breakoutBusy ? 'Starting…' : 'Start breakout'}
              </button>
            </div>
          </div>
        )}

        {tab === 'breakout' && room.breakout?.active && (
          <div className="space-y-3">
            <div className="rounded-lg border border-indigo-400/30 bg-indigo-500/10 px-3 py-2 text-[11px] text-indigo-200">
              Breakout is active — only each group's members (and admins) can edit its file.
            </div>
            <ul className="space-y-2">
              {room.breakout.groups.map((g) => (
                <li key={g.id} className="rounded-lg bg-white/5 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-200">{g.name}</span>
                    <button onClick={() => onOpenFile?.(g.path)} className="text-indigo-300 hover:text-indigo-200">Jump to file</button>
                  </div>
                  <div className="mt-0.5 text-slate-500">
                    {g.memberUserIds.map((uid) => roster.find((p) => p.userId === uid)?.name || uid).join(', ') || '(no members)'}
                  </div>
                  <div className="mt-0.5 truncate text-slate-600">{g.path}</div>
                </li>
              ))}
            </ul>
            <button
              onClick={endBreakout} disabled={breakoutBusy}
              className="w-full rounded-lg bg-rose-500/90 py-2 text-sm font-medium hover:bg-rose-400 disabled:opacity-50"
            >
              {breakoutBusy ? 'Ending…' : 'End breakout (merge back)'}
            </button>
          </div>
        )}

        {tab === 'learning' && (
          <div className="space-y-5">
            <p className="text-xs text-slate-500">
              Turn on a structured, chapter-by-chapter course for everyone in this room. Students write the code themselves,
              it's graded by real execution, and an AI tutor gives hints only — never the answer. A chapter unlocks only
              after they pass every test <em>and</em> explain their solution.
            </p>

            <div>
              <label className="mb-1 block text-xs uppercase tracking-wide text-slate-500">Course language</label>
              <select
                value={learnDraftLanguage}
                disabled={learnBusy || learnLanguages.length === 0}
                onChange={(e) => {
                  setLearnDraftLanguage(e.target.value);
                  // Switching language while it's already on re-points the room
                  // immediately; each student's progress is kept per language.
                  if (room.learningMode?.enabled) setLearningMode(true, e.target.value);
                }}
                className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm"
              >
                {learnLanguages.map((l) => (
                  <option key={l.language} value={l.language}>{l.title}</option>
                ))}
              </select>
              {(() => {
                const picked = learnLanguages.find((l) => l.language === learnDraftLanguage);
                return picked && <div className="mt-1 text-[11px] text-slate-500">{picked.chapters} chapters · {picked.tasks} graded tasks</div>;
              })()}
            </div>

            <ToggleRow
              label="Learning Mode"
              description="Shows a Learn button to everyone in the room."
              checked={Boolean(room.learningMode?.enabled)}
              onChange={() => {
                if (learnBusy || !learnDraftLanguage) return;
                setLearningMode(!room.learningMode?.enabled, learnDraftLanguage);
              }}
            />

            {room.learningMode?.enabled && (
              <div className="border-t border-white/10 pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wide text-slate-500">Class progress</span>
                  <button onClick={loadClassProgress} className="text-xs text-indigo-300 hover:text-indigo-200">Refresh</button>
                </div>
                {!classProgress || classProgress.rows.length === 0 ? (
                  <p className="text-xs text-slate-500">No one has started yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {classProgress.rows.map((r) => {
                      const totalTasks = learnLanguages.find((l) => l.language === room.learningMode.language)?.tasks;
                      return (
                        <li key={r.userId} className="rounded-lg bg-white/5 px-3 py-2 text-xs">
                          <div className="flex justify-between">
                            <span className="font-medium text-white">{r.userName}</span>
                            <span className="text-slate-400">{r.passedTasks.length}{totalTasks ? `/${totalTasks}` : ''} tasks</span>
                          </div>
                          <div className="mt-1 text-slate-500">
                            {plural(r.masteredChapters.length, 'chapter')} mastered · {plural(r.totalAttempts, 'test run')} · {plural(r.totalHints, 'hint')}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p className="mt-2 text-[11px] text-slate-600">Progress only — you can't see students' code from here.</p>
              </div>
            )}
          </div>
        )}

        {tab === 'terminal' && <TerminalPanel emit={emit} on={on} />}
      </div>
    </div>
  );
}

function plural(n, noun) {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

function ToggleRow({ label, description, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="text-sm text-slate-200">{label}</div>
        <div className="text-xs text-slate-500">{description}</div>
      </div>
      <button
        onClick={onChange}
        className={`h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-indigo-500' : 'bg-white/10'}`}
      >
        <span className={`block h-5 w-5 translate-y-0.5 rounded-full bg-white transition ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
      </button>
    </div>
  );
}

function StatRow({ label, value }) {
  return (
    <div className="flex justify-between rounded-lg bg-white/5 px-3 py-2">
      <span className="text-slate-400">{label}</span><span className="font-medium text-white">{value}</span>
    </div>
  );
}
