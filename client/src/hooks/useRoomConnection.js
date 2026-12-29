import { useEffect, useRef, useState, useCallback } from 'react';
import * as Y from 'yjs';
import { getSocket } from '../lib/socket.js';

// Owns the socket connection, the Yjs replica, and all room-scoped state for a
// single room. Reconnection resynchronises via state vectors (FR-37) instead of
// re-fetching the whole document.
export function useRoomConnection(roomId, accessToken) {
  const [status, setStatus] = useState('connecting'); // connecting | connected | reconnecting | disconnected | error
  const [room, setRoom] = useState(null);
  const [you, setYou] = useState(null);
  const [roster, setRoster] = useState([]);
  const [files, setFiles] = useState([]);
  const [voiceUserIds, setVoiceUserIds] = useState([]);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [fatalError, setFatalError] = useState(null);
  const [removed, setRemoved] = useState(false);
  const [spotlightUserId, setSpotlightUserId] = useState(null);

  // Tied to which room the current doc actually belongs to (not just "has one
  // been created yet") so a genuine room switch gets a fresh replica, while
  // React 18 StrictMode's dev-only mount→cleanup→remount cycle — which reuses
  // the same roomId/accessToken — correctly reuses the existing one instead of
  // destroying it out from under any child that already captured a reference.
  const docRef = useRef(null);
  const docRoomIdRef = useRef(null);
  if (!docRef.current || docRoomIdRef.current !== roomId) {
    docRef.current?.destroy();
    docRef.current = new Y.Doc();
    docRoomIdRef.current = roomId;
  }
  const socketRef = useRef(null);
  const listenersRef = useRef(new Set());

  const emit = useCallback((event, payload, ack) => {
    socketRef.current?.emit(event, { roomId, ...payload }, ack);
  }, [roomId]);

  // Lets Editor.jsx / VoicePanel.jsx subscribe to raw socket events without each
  // owning a connection.
  const on = useCallback((event, handler) => {
    const socket = socketRef.current;
    if (!socket) return () => {};
    socket.on(event, handler);
    return () => socket.off(event, handler);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    const socket = getSocket(accessToken);
    socketRef.current = socket;
    let cancelled = false;

    function join() {
      socket.emit('room:join', { roomId }, (res) => {
        if (cancelled) return;
        if (res?.error) {
          setFatalError(res.error);
          setStatus('error');
          return;
        }
        Y.applyUpdate(docRef.current, new Uint8Array(res.docState), 'server');
        setRoom(res.room);
        setYou(res.you);
        setRoster(res.roster);
        setFiles(res.files || []);
        setSpotlightUserId(res.spotlightUserId ?? null);
        setStatus('connected');
      });
    }

    function onConnect() {
      setStatus((prev) => (prev === 'connecting' ? 'connecting' : 'reconnecting'));
      join();
    }

    socket.on('connect', onConnect);
    socket.on('disconnect', () => setStatus('reconnecting'));
    socket.on('connect_error', () => setStatus('error'));

    socket.on('roster:update', (r) => setRoster(r));
    socket.on('roster:update:selfMute', ({ userId, selfMuted }) => {
      setRoster((prev) => prev.map((p) => (p.userId === userId ? { ...p, selfMuted } : p)));
    });
    socket.on('voice:state', ({ voiceUserIds: ids }) => setVoiceUserIds(ids));
    socket.on('voice:speaking', ({ userId, speaking }) => {
      setRoster((prev) => prev.map((p) => (p.userId === userId ? { ...p, speaking } : p)));
    });
    socket.on('doc:persisted', ({ at }) => setLastSavedAt(at));
    socket.on('room:locked', ({ docLocked }) => setRoom((r) => (r ? { ...r, docLocked } : r)));
    socket.on('room:languageChanged', ({ language }) => setRoom((r) => (r ? { ...r, language } : r)));
    socket.on('room:aiPolicyChanged', (aiPolicy) => setRoom((r) => (r ? { ...r, aiPolicy } : r)));
    socket.on('room:testCasesChanged', ({ testCases }) => setRoom((r) => (r ? { ...r, testCases } : r)));
    socket.on('room:learningModeChanged', (learningMode) => setRoom((r) => (r ? { ...r, learningMode } : r)));
    socket.on('room:spotlightChanged', ({ userId }) => setSpotlightUserId(userId));
    socket.on('room:breakoutChanged', ({ active, groups }) => setRoom((r) => (r ? { ...r, breakout: { active, groups } } : r)));
    socket.on('room:closed', () => setFatalError('room_closed'));
    socket.on('you:roleChanged', ({ role }) => setYou((y) => (y ? { ...y, role } : y)));
    socket.on('you:removed', () => setRemoved(true));

    // Targeted file-tree reconciliation — never triggered by ordinary doc:update
    // (keystrokes), only by explicit file:create/rename/delete actions.
    socket.on('file:treeChanged', ({ action, path, oldPath }) => {
      setFiles((prev) => {
        if (action === 'create') return prev.some((f) => f.path === path) ? prev : [...prev, { path }];
        if (action === 'delete') return prev.filter((f) => f.path !== path);
        if (action === 'rename') return prev.map((f) => (f.path === oldPath ? { path } : f));
        return prev;
      });
    });

    socket.connect();
    return () => {
      cancelled = true;
      socket.removeAllListeners();
      socket.disconnect();
      // Deliberately NOT destroying/recreating docRef.current here: every join()
      // (including on reconnect) re-applies the full current docState via
      // Y.applyUpdate, which is safe and idempotent for a CRDT — replacing the
      // ref was redundant and actively harmful under React 18 StrictMode, whose
      // dev-only mount→cleanup→remount cycle would destroy the doc out from
      // under any child (e.g. CodeEditor) that had already captured a reference
      // to it, since a ref reassignment doesn't itself trigger a re-render to
      // propagate the new instance down.
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, accessToken]);

  return {
    status, room, you, roster, files, voiceUserIds, lastSavedAt, fatalError, removed, spotlightUserId,
    doc: docRef.current, emit, on, socket: socketRef
  };
}
