import * as vscode from 'vscode';
import { RoomConnection } from '../connection/roomConnection';
import { VoiceHostMessage, VoiceWebviewMessage } from '../connection/protocolTypes';

function nonce(): string {
  let text = '';
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) text += chars.charAt(Math.floor(Math.random() * chars.length));
  return text;
}

// The extension-host half of the voice channel bridge. getUserMedia/
// RTCPeerConnection only exist in a browser context (this webview), not the
// Node.js extension host where RoomConnection's actual authenticated socket
// lives — so every voice:* wire event is relayed through here as a plain
// postMessage in both directions. See media/voicePanel.js for the browser
// half (a near-1:1 port of client/src/components/VoicePanel.jsx's mesh logic).
export class VoiceViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private readonly disposables: vscode.Disposable[] = [];
  private lastState: VoiceHostMessage | undefined;
  private readonly cspNonce = nonce();

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly roomConnection: RoomConnection,
    private readonly output: vscode.OutputChannel
  ) {
    this.disposables.push(
      roomConnection.onStateChanged(() => this.pushState()),
      roomConnection.onVoiceSignal(({ fromUserId, signal }) => this.post({ type: 'signal', fromUserId, signal })),
      roomConnection.onVoiceForceDisconnect(({ userId }) => this.post({ type: 'forceDisconnect', userId }))
    );
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true, localResourceRoots: [this.extensionUri] };
    webviewView.webview.html = this.getHtml(webviewView.webview);

    const sub = webviewView.webview.onDidReceiveMessage((msg: VoiceWebviewMessage) => this.handleWebviewMessage(msg));
    webviewView.onDidDispose(() => {
      sub.dispose();
      if (this.view === webviewView) this.view = undefined;
    });
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }

  private handleWebviewMessage(msg: VoiceWebviewMessage): void {
    switch (msg.type) {
      case 'ready':
        // Replay-on-ready avoids a race between setting webview.html and the
        // webview's own script attaching its message listener.
        if (this.lastState) this.post(this.lastState);
        else this.pushState();
        return;
      case 'join':
        this.roomConnection.emit('voice:join', {}, (res) => {
          const ok = Boolean(res?.ok);
          this.post({ type: 'joinResult', ok, error: res?.error, peers: (res as { peers?: string[] })?.peers });
        });
        return;
      case 'leave':
        this.roomConnection.emit('voice:leave', {});
        return;
      case 'signal':
        this.roomConnection.emit('voice:signal', { toUserId: msg.toUserId, signal: msg.signal });
        return;
      case 'speaking':
        this.roomConnection.emit('voice:speaking', { speaking: msg.speaking });
        return;
      case 'selfMute':
        this.roomConnection.emit('voice:selfMute', { muted: msg.muted });
        return;
      case 'log':
        this.output.appendLine(`[codeorbit voice] ${msg.level}: ${msg.message}`);
        return;
    }
  }

  private pushState(): void {
    const state = this.roomConnection.getState();
    const message: VoiceHostMessage = state
      ? { type: 'state', connected: true, myUserId: state.you.userId, roster: state.roster, voiceUserIds: state.voiceUserIds }
      : { type: 'state', connected: false, myUserId: null, roster: [], voiceUserIds: [] };
    this.post(message);
  }

  private post(message: VoiceHostMessage): void {
    if (message.type === 'state') this.lastState = message;
    void this.view?.webview.postMessage(message);
  }

  private getHtml(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'voicePanel.js'));
    const csp = [
      "default-src 'none'",
      `script-src 'nonce-${this.cspNonce}'`,
      "style-src 'unsafe-inline'",
      // RTCPeerConnection's ICE gathering is subject to CSP connect-src too —
      // omitting stun: here would fail ICE candidate gathering silently.
      'connect-src stun: https: wss: ws:'
    ].join('; ');
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <style>
    body { font-family: var(--vscode-font-family); padding: 8px; color: var(--vscode-foreground); }
    button { width: 100%; padding: 6px; margin-top: 6px; cursor: pointer; }
    #error { color: var(--vscode-errorForeground); font-size: 12px; margin-top: 6px; }
  </style>
</head>
<body>
  <button id="joinLeaveBtn">Join voice</button>
  <button id="muteBtn" style="display:none">🎙️ Mute</button>
  <p id="error"></p>
  <script nonce="${this.cspNonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
