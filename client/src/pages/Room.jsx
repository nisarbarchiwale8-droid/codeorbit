import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useRoomConnection } from '../hooks/useRoomConnection.js';
import CodeEditor from '../components/CodeEditor.jsx';
import FileTree from '../components/FileTree.jsx';
import FileTabs from '../components/FileTabs.jsx';
import Roster from '../components/Roster.jsx';
import VoicePanel from '../components/VoicePanel.jsx';
import ChatPanel from '../components/ChatPanel.jsx';
import AdminPanel from '../components/AdminPanel.jsx';
import StatusBar from '../components/StatusBar.jsx';
import RunPanel from '../components/RunPanel.jsx';
import TestGradingPanel from '../components/TestGradingPanel.jsx';
import LearningPanel from '../components/LearningPanel.jsx';

const FILE_ERROR_MESSAGES = {
  forbidden: 'You do not have edit rights in this room.',
  invalid_path: 'That is not a valid file path.',
  file_exists: 'A file already exists at that path.',
  file_not_found: 'That file no longer exists.',
  too_many_files: 'This room has reached its file limit.',
  cannot_delete_last_file: 'A project must have at least one file.'
};

export default function Room() {
  const { roomId } = useParams();
  const { user, accessToken } = useAuth();
  const navigate = useNavigate();
  // The study path opens a practice room with ?learn=1 so the Learning panel is already up,
  // optionally on a given chapter, and with a way back to the lesson it came from.
  const [params] = useSearchParams();
  const {
    status, room, you, roster, files, voiceUserIds, lastSavedAt, fatalError, removed, spotlightUserId,
    doc, emit, on
  } = useRoomConnection(roomId, accessToken);

  const [adminOpen, setAdminOpen] = useState(false);
  const [learnOpen, setLearnOpen] = useState(() => params.get('learn') === '1');
  const backParam = params.get('back');
  const backTo = backParam && /^\/path(\/[A-Za-z0-9]+){0,2}$/.test(backParam) ? backParam : null;
  const [activePath, setActivePath] = useState(null);
  const [openPaths, setOpenPaths] = useState([]);
  const [fileError, setFileError] = useState('');
  const [appHosting, setAppHosting] = useState({ status: 'stopped' });
  const [dismissedSpotlight, setDismissedSpotlight] = useState(false);
  const editorApiRef = useRef(null);

  const editable = useMemo(() => {
    if (!room || !you) return false;
    if (you.role === 'admin') return true;
    if (room.docLocked) return false;
    return you.role === 'editor';
  }, [room, you]);

  // Mirrors the server's canEditFile check (server/src/realtime/permissions.js)
  // for UI responsiveness only — the server-side check is the actual
  // enforcement, since a bypassed client could still send a raw doc:update.
  const canEditPath = useCallback((path) => {
    if (!editable) return false;
    if (you.role === 'admin') return true;
    const breakout = room.breakout;
    if (!breakout?.active) return true;
    const group = breakout.groups.find((g) => g.path === path);
    return !group || group.memberUserIds.includes(user.id);
  }, [editable, you, room?.breakout, user.id]);

  // Open the first file once the project list arrives.
  useEffect(() => {
    if (!activePath && files.length > 0) {
      setActivePath(files[0].path);
      setOpenPaths([files[0].path]);
    }
  }, [files, activePath]);

  // A file deleted/renamed elsewhere in the room must not leave activePath/openPaths
  // pointing at something that no longer exists.
  useEffect(() => {
    const off = on('file:treeChanged', ({ action, path, oldPath }) => {
      if (action === 'delete') {
        setOpenPaths((prev) => prev.filter((p) => p !== path));
        setActivePath((prev) => {
          if (prev !== path) return prev;
          const remaining = files.filter((f) => f.path !== path);
          return remaining[0]?.path || null;
        });
      } else if (action === 'rename') {
        setOpenPaths((prev) => prev.map((p) => (p === oldPath ? path : p)));
        setActivePath((prev) => (prev === oldPath ? path : prev));
      }
    });
    return off;
  }, [on, files]);

  // Visible to every role once running — starting/stopping is admin-gated, but
  // seeing the live link once it exists is not.
  useEffect(() => {
    const off = on('apphost:statusChanged', (status) => setAppHosting(status));
    return off;
  }, [on]);

  // If the teacher switches Learning Mode off while a student has the
  // workspace open, close it rather than leave them on a panel whose every
  // request would now fail with not_enabled.
  const learningEnabled = Boolean(room?.learningMode?.enabled);
  useEffect(() => {
    // Only once the room has loaded: before that learningEnabled is false simply because nothing has arrived yet.
    if (room && !learningEnabled) setLearnOpen(false);
  }, [room, learningEnabled]);

  // Reset the local "stop following" opt-out whenever spotlight target changes
  // (including turning off) — only the admin ends it for everyone; an
  // individual dismissing the banner only affects their own tab.
  useEffect(() => {
    setDismissedSpotlight(false);
  }, [spotlightUserId]);

  // Follow the spotlighted user's open file and cursor. Coexists with
  // CodeEditor's own internal awareness:update listener (on() supports
  // multiple independent subscribers per event) — this one is purely for the
  // spotlight-follow behavior, not for rendering remote cursor widgets.
  useEffect(() => {
    if (!spotlightUserId || spotlightUserId === user.id || dismissedSpotlight) return;
    const off = on('awareness:update', (payload) => {
      if (payload.userId !== spotlightUserId) return;
      if (payload.path && payload.path !== activePath) openFile(payload.path);
      if (payload.cursor && payload.path === activePath) {
        editorApiRef.current?.editor?.revealPositionInCenter({ lineNumber: payload.cursor.line, column: payload.cursor.column });
      }
    });
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, spotlightUserId, user.id, activePath, dismissedSpotlight]);

  function showFileError(code) {
    setFileError(FILE_ERROR_MESSAGES[code] || 'Something went wrong.');
    setTimeout(() => setFileError(''), 3000);
  }

  function openFile(path) {
    setActivePath(path);
    setOpenPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
  }

  function createFile(path) {
    emit('file:create', { path }, (res) => (res?.ok ? openFile(path) : showFileError(res?.error)));
  }

  // A folder has no existence of its own on the server — it's derived purely
  // from '/' in file paths (see FileTree.jsx). Creating an otherwise-empty
  // folder means creating a placeholder file inside it, the same convention
  // git itself uses; FileTree.jsx hides this specific filename from view.
  function createFolder(path) {
    emit('file:create', { path: `${path}/.gitkeep` }, (res) => { if (!res?.ok) showFileError(res?.error); });
  }

  function renameFile(oldPath, newPath) {
    emit('file:rename', { oldPath, newPath }, (res) => { if (!res?.ok) showFileError(res?.error); });
  }

  function deleteFile(path) {
    if (!confirm(`Delete ${path}? This cannot be undone.`)) return;
    emit('file:delete', { path }, (res) => { if (!res?.ok) showFileError(res?.error); });
  }

  // No batch/recursive delete on the server — a folder is just every file
  // whose path starts with its prefix, so deleting it means deleting each one.
  function deleteFolder(dirPath) {
    const toDelete = files.filter((f) => f.path === dirPath || f.path.startsWith(`${dirPath}/`)).map((f) => f.path);
    if (toDelete.length === 0) return;
    if (!confirm(`Delete folder "${dirPath}" and everything inside it (${toDelete.length} file${toDelete.length === 1 ? '' : 's'})? This cannot be undone.`)) return;
    for (const path of toDelete) {
      emit('file:delete', { path }, (res) => { if (!res?.ok) showFileError(res?.error); });
    }
  }

  function closeTab(path) {
    setOpenPaths((prev) => {
      const next = prev.filter((p) => p !== path);
      if (activePath === path) setActivePath(next[next.length - 1] || files[0]?.path || null);
      return next;
    });
  }

  if (removed) return <FatalScreen title="Removed from room" message="An administrator removed you from this room." navigate={navigate} />;
  if (fatalError) return <FatalScreen title="Unable to join room" message={describeFatalError(fatalError)} navigate={navigate} />;
  if (!room || !you) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-slate-400">
        <div className="animate-pulse text-sm">Joining room…</div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-slate-950 text-slate-100">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/dashboard')} className="text-slate-500 hover:text-white">←</button>
          <div>
            <div className="text-sm font-semibold text-white">{room.title}</div>
            <div className="text-[11px] text-slate-500">{room.code}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {learningEnabled && (
            <button onClick={() => setLearnOpen(true)}
              className="rounded-lg bg-indigo-500/20 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/30">
              📚 Learn {room.learningMode.language}
            </button>
          )}
          {appHosting.status === 'running' && appHosting.url && (
            <a href={appHosting.url} target="_blank" rel="noreferrer"
              className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/30">
              App live ↗
            </a>
          )}
          <span className="flex items-center gap-1.5 text-xs text-slate-400">
            <span className="h-2 w-2 rounded-full" style={{ background: user.color }} /> {user.name}
          </span>
          {you.role === 'admin' && (
            <button onClick={() => setAdminOpen((v) => !v)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/20">
              Admin
            </button>
          )}
        </div>
      </header>

      {spotlightUserId && spotlightUserId !== user.id && !dismissedSpotlight && (
        <div className="flex items-center justify-between bg-indigo-500/10 px-4 py-1.5 text-xs text-indigo-300">
          <span>👁 Following {roster.find((p) => p.userId === spotlightUserId)?.name || 'a participant'} — your view is synced to their open file.</span>
          <button onClick={() => setDismissedSpotlight(true)} className="text-indigo-400 hover:text-indigo-200">Stop following</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="w-52 shrink-0 border-r border-white/10">
          {fileError && <div className="bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">{fileError}</div>}
          <FileTree
            files={files} activePath={activePath} onOpen={openFile} editable={editable}
            onCreate={createFile} onCreateFolder={createFolder} onRename={renameFile} onDelete={deleteFile}
            onDeleteFolder={deleteFolder} canEditPath={canEditPath}
          />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <FileTabs openPaths={openPaths} activePath={activePath} onSelect={setActivePath} onClose={closeTab} />
          {!editable && (
            <div className="bg-amber-500/10 px-4 py-1.5 text-xs text-amber-300">
              You are in read-only mode {room.docLocked ? '— the document is locked by the administrator.' : '— you do not currently hold edit rights.'}
            </div>
          )}
          {editable && !canEditPath(activePath) && (
            <div className="bg-amber-500/10 px-4 py-1.5 text-xs text-amber-300">
              This file belongs to another breakout group — you can view it but not edit it.
            </div>
          )}
          <div className="min-h-0 flex-1">
            <CodeEditor
              doc={doc} emit={emit} on={on} editable={canEditPath(activePath)} activePath={activePath}
              myUserId={user.id} onReady={(editor, monaco) => { editorApiRef.current = { editor, monaco }; }}
            />
          </div>
          <RunPanel emit={emit} editable={editable} activePath={activePath} />
          <TestGradingPanel emit={emit} editable={editable} activePath={activePath} testCases={room.testCases} />
          <StatusBar status={status} lastSavedAt={lastSavedAt} docLocked={room.docLocked} you={you} />
        </div>

        <aside className="flex min-h-0 w-80 shrink-0 flex-col border-l border-white/10">
          <div className="border-b border-white/10 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Participants ({roster.length})
          </div>
          <div className="max-h-48 overflow-y-auto">
            <Roster
              roster={roster} you={you} myUserId={user.id}
              onSetRole={(targetUserId, role) => emit('admin:setRole', { targetUserId, role })}
              onRemove={(targetUserId) => { if (confirm('Remove this participant from the room?')) emit('admin:removeParticipant', { targetUserId }); }}
              spotlightUserId={spotlightUserId}
              onSetSpotlight={(targetUserId, active) => emit('admin:spotlight:set', { targetUserId, active })}
            />
          </div>
          <VoicePanel emit={emit} on={on} you={you} roster={roster} myUserId={user.id} voiceUserIds={voiceUserIds} />
          <ChatPanel
            emit={emit} on={on} roomId={roomId} myUserId={user.id} editable={editable}
            aiEnabled={Boolean(room.aiPolicy?.enabled)} editorApiRef={editorApiRef}
          />
        </aside>

        {adminOpen && you.role === 'admin' && (
          <AdminPanel room={room} roomId={roomId} emit={emit} on={on} onClose={() => setAdminOpen(false)} roster={roster} onOpenFile={openFile} />
        )}
      </div>

      {learnOpen && learningEnabled && (
        <LearningPanel
          emit={emit} language={room.learningMode.language} userId={user.id}
          focusChapterId={params.get('chapter')}
          backLabel={backTo ? '← Back to my lesson' : undefined}
          onClose={() => (backTo ? navigate(backTo) : setLearnOpen(false))}
        />
      )}
    </div>
  );
}

function describeFatalError(code) {
  switch (code) {
    case 'room_not_found': return 'This room does not exist or has been closed.';
    case 'removed_from_room': return 'You were previously removed from this room.';
    case 'room_full': return 'This room has reached its participant limit.';
    case 'room_closed': return 'The administrator has closed this room.';
    default: return 'Something went wrong connecting to this room.';
  }
}

function FatalScreen({ title, message, navigate }) {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-4 bg-slate-950 text-center text-slate-100">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="max-w-sm text-sm text-slate-400">{message}</p>
      <button onClick={() => navigate('/dashboard')} className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium hover:bg-indigo-400">
        Back to dashboard
      </button>
    </div>
  );
}
