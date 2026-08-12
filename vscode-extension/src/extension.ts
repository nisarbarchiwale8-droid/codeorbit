import * as vscode from 'vscode';
import { AuthManager } from './auth/authManager';
import { RoomConnection } from './connection/roomConnection';
import { TokenRefreshScheduler } from './connection/tokenRefresh';
import { CodeOrbitFileSystemProvider, CODEORBIT_SCHEME } from './filesystem/codeOrbitFileSystemProvider';
import { BindingRegistry } from './binding/bindingRegistry';
import { AwarenessManager } from './awareness/awarenessManager';
import { FileTreeProvider } from './views/fileTreeProvider';
import { ParticipantsTreeProvider } from './views/participantsTreeProvider';
import { VoiceViewProvider } from './voice/voiceViewProvider';
import { StatusBarController } from './statusBar';
import { registerCommands } from './commands';

const ROOM_CLOSED_MESSAGES: Record<string, string> = {
  room_closed: 'The administrator closed this room.',
  removed_from_room: 'You were removed from this room.',
  room_not_found: 'This room does not exist or has been closed.',
  room_full: 'This room has reached its participant limit.',
  session_expired: 'Your session expired — please sign in again.',
  internal_error: 'The server hit an unexpected error joining this room.'
};

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const output = vscode.window.createOutputChannel('CodeOrbit');
  context.subscriptions.push(output);

  const authManager = new AuthManager(context);
  const roomConnection = new RoomConnection(authManager, output);
  const tokenRefresh = new TokenRefreshScheduler(authManager, roomConnection, output);
  const fileSystemProvider = new CodeOrbitFileSystemProvider(roomConnection);
  const bindingRegistry = new BindingRegistry(roomConnection, output);
  const awarenessManager = new AwarenessManager(roomConnection);
  const fileTreeProvider = new FileTreeProvider(roomConnection);
  const participantsTreeProvider = new ParticipantsTreeProvider(roomConnection);
  const voiceViewProvider = new VoiceViewProvider(context.extensionUri, roomConnection, output);
  const statusBar = new StatusBarController(roomConnection);

  context.subscriptions.push(
    roomConnection,
    tokenRefresh,
    vscode.workspace.registerFileSystemProvider(CODEORBIT_SCHEME, fileSystemProvider, { isCaseSensitive: true }),
    bindingRegistry,
    awarenessManager,
    vscode.window.registerTreeDataProvider('codeorbit.files', fileTreeProvider),
    fileTreeProvider,
    vscode.window.registerTreeDataProvider('codeorbit.participants', participantsTreeProvider),
    participantsTreeProvider,
    // retainContextWhenHidden keeps an active call alive when the user
    // switches away from the CodeOrbit sidebar to e.g. the Explorer — without
    // it, VS Code tears down and recreates the webview (and its WebRTC state)
    // every time the view is hidden and reshown.
    vscode.window.registerWebviewViewProvider('codeorbit.voice', voiceViewProvider, {
      webviewOptions: { retainContextWhenHidden: true }
    }),
    voiceViewProvider,
    statusBar
  );

  registerCommands(context, authManager, roomConnection);

  // Mount/unmount the room's virtual workspace folder reactively — one
  // folder for the currently-connected room, added/removed as state
  // transitions to/from null (join / leave / room closed).
  let mountedRoomId: string | null = null;
  context.subscriptions.push(
    roomConnection.onStateChanged(async (state) => {
      await vscode.commands.executeCommand('setContext', 'codeorbit.connected', Boolean(state));
      if (state && state.roomId !== mountedRoomId) {
        mountedRoomId = state.roomId;
        const folderCount = vscode.workspace.workspaceFolders?.length ?? 0;
        vscode.workspace.updateWorkspaceFolders(folderCount, 0, {
          uri: vscode.Uri.parse(`${CODEORBIT_SCHEME}://${state.roomId}/`),
          name: `CodeOrbit: ${state.room.title}`
        });
      } else if (!state && mountedRoomId) {
        const folders = vscode.workspace.workspaceFolders ?? [];
        const index = folders.findIndex((f) => f.uri.scheme === CODEORBIT_SCHEME);
        if (index !== -1) vscode.workspace.updateWorkspaceFolders(index, 1);
        mountedRoomId = null;
      }
    }),
    roomConnection.onRoomClosed((code) => {
      const message = ROOM_CLOSED_MESSAGES[code] || `Disconnected from the room (${code}).`;
      vscode.window.showWarningMessage(`CodeOrbit: ${message}`);
      roomConnection.disconnectRoom();
    }),
    authManager.onAuthChanged((user) => {
      if (user) tokenRefresh.start();
      else tokenRefresh.stop();
    })
  );

  const restored = await authManager.restoreSession();
  if (restored) {
    tokenRefresh.start();
    output.appendLine(`[codeorbit] restored session for ${authManager.getUser()?.name}`);
  }
}

export function deactivate(): void {
  // All cleanup is handled via context.subscriptions disposal.
}
