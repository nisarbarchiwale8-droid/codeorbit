import { useEffect, useRef, useState, useCallback } from 'react';

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

// Peer-to-peer voice mesh over WebRTC. The platform's own authenticated socket
// gateway is the only signalling channel (FR-24), so speaking rights are
// enforced there — this component only ever does what the server allows.
export default function VoicePanel({ emit, on, you, roster, myUserId }) {
  const [inVoice, setInVoice] = useState(false);
  const [selfMuted, setSelfMuted] = useState(false);
  const [error, setError] = useState('');
  const localStreamRef = useRef(null);
  const peersRef = useRef(new Map());
  const audioElsRef = useRef(new Map());
  const analyserRef = useRef(null);

  const revoked = Boolean(you?.role) && roster.find((p) => p.userId === myUserId)?.voiceRevoked;

  const teardownPeer = useCallback((userId) => {
    const pc = peersRef.current.get(userId);
    if (pc) { pc.close(); peersRef.current.delete(userId); }
    const el = audioElsRef.current.get(userId);
    if (el) { el.srcObject = null; el.remove(); audioElsRef.current.delete(userId); }
  }, []);

  const leaveVoice = useCallback(() => {
    emit('voice:leave', {});
    for (const userId of [...peersRef.current.keys()]) teardownPeer(userId);
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    cancelAnimationFrame(analyserRef.current);
    setInVoice(false);
  }, [emit, teardownPeer]);

  function createPeerConnection(remoteUserId) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    localStreamRef.current?.getTracks().forEach((t) => pc.addTrack(t, localStreamRef.current));
    pc.onicecandidate = (e) => {
      if (e.candidate) emit('voice:signal', { toUserId: remoteUserId, signal: { type: 'candidate', candidate: e.candidate } });
    };
    pc.ontrack = (e) => {
      let el = audioElsRef.current.get(remoteUserId);
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        document.body.appendChild(el);
        audioElsRef.current.set(remoteUserId, el);
      }
      el.srcObject = e.streams[0];
    };
    peersRef.current.set(remoteUserId, pc);
    return pc;
  }

  async function joinVoice() {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
      stream.getAudioTracks().forEach((t) => { t.enabled = !selfMuted; });
      startSpeakingDetector(stream);

      emit('voice:join', {}, async (res) => {
        if (res?.error) {
          setError(res.error === 'speaking_not_permitted' ? 'You do not currently hold speaking rights in this room.' :
                    res.error === 'voice_room_full' ? 'The voice channel is full.' : res.error);
          stream.getTracks().forEach((t) => t.stop());
          localStreamRef.current = null;
          return;
        }
        setInVoice(true);
        for (const peerId of res.peers || []) {
          const pc = createPeerConnection(peerId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          emit('voice:signal', { toUserId: peerId, signal: { type: 'offer', sdp: offer } });
        }
      });
    } catch {
      setError('Microphone access was denied or is unavailable.');
    }
  }

  function startSpeakingDetector(stream) {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let wasSpeaking = false;
    let lastEmit = 0;
    function tick() {
      analyser.getByteFrequencyData(data);
      const avg = data.reduce((a, b) => a + b, 0) / data.length;
      const speaking = avg > 12 && !selfMuted;
      const now = Date.now();
      if (speaking !== wasSpeaking && now - lastEmit > 200) {
        wasSpeaking = speaking;
        lastEmit = now;
        emit('voice:speaking', { speaking });
      }
      analyserRef.current = requestAnimationFrame(tick);
    }
    tick();
  }

  function toggleSelfMute() {
    const next = !selfMuted;
    setSelfMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = !next; });
    emit('voice:selfMute', { muted: next });
    if (next) emit('voice:speaking', { speaking: false });
  }

  useEffect(() => {
    const offSignal = on('voice:signal', async ({ fromUserId, signal }) => {
      let pc = peersRef.current.get(fromUserId);
      if (signal.type === 'offer') {
        if (!pc) pc = createPeerConnection(fromUserId);
        await pc.setRemoteDescription(signal.sdp);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        emit('voice:signal', { toUserId: fromUserId, signal: { type: 'answer', sdp: answer } });
      } else if (signal.type === 'answer' && pc) {
        await pc.setRemoteDescription(signal.sdp);
      } else if (signal.type === 'candidate' && pc) {
        try { await pc.addIceCandidate(signal.candidate); } catch { /* benign race on close */ }
      }
    });

    // Server-enforced revocation: tear down the connection irrespective of what
    // this client would otherwise choose to do (FR-26).
    const offForce = on('voice:forceDisconnect', ({ userId }) => {
      if (userId === myUserId) {
        leaveVoice();
        setError('An administrator revoked your speaking rights.');
      } else {
        teardownPeer(userId);
      }
    });

    return () => { offSignal(); offForce(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, myUserId]);

  useEffect(() => () => leaveVoice(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="border-t border-white/10 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Voice channel</h3>
        {inVoice && (
          <button onClick={toggleSelfMute} className="text-xs text-slate-400 hover:text-white">
            {selfMuted ? '🔈 Unmute' : '🎙️ Mute'}
          </button>
        )}
      </div>
      {error && <p className="mb-2 text-xs text-rose-400">{error}</p>}
      {!inVoice ? (
        <button
          onClick={joinVoice}
          disabled={revoked}
          className="w-full rounded-lg bg-emerald-500/90 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {revoked ? 'Speaking rights revoked' : 'Join voice'}
        </button>
      ) : (
        <button onClick={leaveVoice} className="w-full rounded-lg bg-rose-500/90 py-2 text-sm font-medium hover:bg-rose-400">
          Leave voice
        </button>
      )}
    </div>
  );
}
