// Plain, unbundled browser script — runs inside the codeorbit.voice webview,
// not the extension host, so it can use getUserMedia/RTCPeerConnection (see
// src/voice/voiceViewProvider.ts for why that split exists). Near-1:1 port of
// client/src/components/VoicePanel.jsx's mesh logic: emit(event, payload) is
// replaced by vscode.postMessage({type, ...payload}); the various on(event)
// listeners are replaced by one window 'message' dispatcher.
(function () {
  const vscode = acquireVsCodeApi();
  const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

  const joinLeaveBtn = document.getElementById('joinLeaveBtn');
  const muteBtn = document.getElementById('muteBtn');
  const errorEl = document.getElementById('error');

  let inVoice = false;
  let selfMuted = false;
  let myUserId = null;
  let roster = [];
  let localStream = null;
  const peers = new Map(); // remoteUserId -> RTCPeerConnection
  const audioEls = new Map(); // remoteUserId -> HTMLAudioElement
  let analyserFrame = null;

  function log(level, message) {
    vscode.postMessage({ type: 'log', level, message });
  }

  function setError(message) {
    errorEl.textContent = message || '';
  }

  function render() {
    const connected = myUserId !== null;
    const revoked = connected && Boolean(roster.find((p) => p.userId === myUserId)?.voiceRevoked);
    joinLeaveBtn.textContent = inVoice ? 'Leave voice' : revoked ? 'Speaking rights revoked' : 'Join voice';
    joinLeaveBtn.disabled = !connected || (!inVoice && revoked);
    muteBtn.style.display = inVoice ? 'block' : 'none';
    muteBtn.textContent = selfMuted ? '🔈 Unmute' : '🎙️ Mute';
  }

  function teardownPeer(userId) {
    const pc = peers.get(userId);
    if (pc) {
      pc.close();
      peers.delete(userId);
    }
    const el = audioEls.get(userId);
    if (el) {
      el.srcObject = null;
      el.remove();
      audioEls.delete(userId);
    }
  }

  function teardownAll() {
    for (const userId of [...peers.keys()]) teardownPeer(userId);
    localStream?.getTracks().forEach((t) => t.stop());
    localStream = null;
    if (analyserFrame) cancelAnimationFrame(analyserFrame);
    analyserFrame = null;
  }

  // notifyHost: false when the room connection is already gone (state message
  // with connected:false, or a server-forced disconnect) — emitting 'leave'
  // in that case would just be a silent no-op host-side anyway, but skipping
  // it keeps intent clear.
  function leaveVoice(notifyHost) {
    if (notifyHost) vscode.postMessage({ type: 'leave' });
    teardownAll();
    inVoice = false;
    render();
  }

  function createPeerConnection(remoteUserId) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    localStream?.getTracks().forEach((t) => pc.addTrack(t, localStream));
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        vscode.postMessage({ type: 'signal', toUserId: remoteUserId, signal: { type: 'candidate', candidate: e.candidate } });
      }
    };
    pc.ontrack = (e) => {
      let el = audioEls.get(remoteUserId);
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        document.body.appendChild(el);
        audioEls.set(remoteUserId, el);
      }
      el.srcObject = e.streams[0];
    };
    peers.set(remoteUserId, pc);
    return pc;
  }

  async function joinVoice() {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStream = stream;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !selfMuted;
      });
      startSpeakingDetector(stream);
      vscode.postMessage({ type: 'join' });
    } catch (err) {
      setError('Microphone access was denied or is unavailable.');
      log('error', 'getUserMedia failed: ' + (err && err.message));
    }
  }

  // There is no native request/response channel over postMessage, and voice
  // join is never concurrent (one button, one in-flight request), so the
  // next 'joinResult' message is always the answer to the most recent 'join'.
  async function handleJoinResult(msg) {
    if (!msg.ok) {
      setError(
        msg.error === 'speaking_not_permitted'
          ? 'You do not currently hold speaking rights in this room.'
          : msg.error === 'voice_room_full'
            ? 'The voice channel is full.'
            : msg.error || 'Could not join voice.'
      );
      localStream?.getTracks().forEach((t) => t.stop());
      localStream = null;
      return;
    }
    inVoice = true;
    render();
    for (const peerId of msg.peers || []) {
      const pc = createPeerConnection(peerId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      vscode.postMessage({ type: 'signal', toUserId: peerId, signal: { type: 'offer', sdp: offer } });
    }
  }

  function startSpeakingDetector(stream) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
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
        vscode.postMessage({ type: 'speaking', speaking });
      }
      analyserFrame = requestAnimationFrame(tick);
    }
    tick();
  }

  function toggleSelfMute() {
    selfMuted = !selfMuted;
    localStream?.getAudioTracks().forEach((t) => {
      t.enabled = !selfMuted;
    });
    vscode.postMessage({ type: 'selfMute', muted: selfMuted });
    if (selfMuted) vscode.postMessage({ type: 'speaking', speaking: false });
    render();
  }

  async function handleSignal({ fromUserId, signal }) {
    let pc = peers.get(fromUserId);
    if (signal.type === 'offer') {
      if (!pc) pc = createPeerConnection(fromUserId);
      await pc.setRemoteDescription(signal.sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      vscode.postMessage({ type: 'signal', toUserId: fromUserId, signal: { type: 'answer', sdp: answer } });
    } else if (signal.type === 'answer' && pc) {
      await pc.setRemoteDescription(signal.sdp);
    } else if (signal.type === 'candidate' && pc) {
      try {
        await pc.addIceCandidate(signal.candidate);
      } catch {
        /* benign race on close */
      }
    }
  }

  joinLeaveBtn.addEventListener('click', () => {
    if (inVoice) leaveVoice(true);
    else joinVoice();
  });
  muteBtn.addEventListener('click', toggleSelfMute);

  window.addEventListener('message', (event) => {
    const msg = event.data;
    switch (msg.type) {
      case 'state':
        myUserId = msg.myUserId;
        roster = msg.roster;
        if (!msg.connected && inVoice) leaveVoice(false);
        else render();
        break;
      case 'joinResult':
        void handleJoinResult(msg);
        break;
      case 'signal':
        void handleSignal(msg);
        break;
      case 'forceDisconnect':
        if (msg.userId === myUserId) {
          leaveVoice(false);
          setError('An administrator revoked your speaking rights.');
        } else {
          teardownPeer(msg.userId);
        }
        break;
    }
  });

  window.addEventListener('beforeunload', () => {
    if (inVoice) leaveVoice(true);
  });

  render();
  vscode.postMessage({ type: 'ready' });
})();
