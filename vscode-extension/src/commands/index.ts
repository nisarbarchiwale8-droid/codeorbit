import * as vscode from 'vscode';
import { AuthManager } from '../auth/authManager';
import { RoomConnection } from '../connection/roomConnection';
import { RoomByCodeResponse } from '../connection/protocolTypes';
import { CODEORBIT_SCHEME } from '../filesystem/codeOrbitFileSystemProvider';
import { FileTreeElement } from '../views/fileTreeProvider';
import { openRoomTerminal, stopRoomTerminal } from '../terminal/terminalManager';

function uriFor(roomId: string, path: string): vscode.Uri {
  return vscode.Uri.parse(`${CODEORBIT_SCHEME}://${roomId}/${path}`);
}

// All file mutations here route through vscode.workspace.fs.* against
// codeorbit:// URIs — i.e. through CodeOrbitFileSystemProvider — rather than
// emitting file:* socket events directly, so there is exactly one code path
// that mutates room files (the provider is authoritative; this is the only caller).
export function registerCommands(context: vscode.ExtensionContext, authManager: AuthManager, roomConnection: RoomConnection): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('codeorbit.login', async () => {
      const email = await vscode.window.showInputBox({ prompt: 'CodeOrbit email', placeHolder: 'you@example.com' });
      if (!email) return;
      const password = await vscode.window.showInputBox({ prompt: 'Password', password: true });
      if (!password) return;
      try {
        await authManager.login(email, password);
        vscode.window.showInformationMessage(`Signed in as ${authManager.getUser()?.name}.`);
      } catch (err) {
        vscode.window.showErrorMessage(`Sign-in failed: ${(err as Error).message}`);
      }
    }),

    vscode.commands.registerCommand('codeorbit.logout', async () => {
      roomConnection.disconnectRoom();
      await authManager.logout();
      vscode.window.showInformationMessage('Signed out of CodeOrbit.');
    }),

    vscode.commands.registerCommand('codeorbit.joinRoom', async () => {
      if (!authManager.isAuthenticated()) {
        vscode.window.showWarningMessage('Sign in to CodeOrbit first.');
        await vscode.commands.executeCommand('codeorbit.login');
        if (!authManager.isAuthenticated()) return;
      }
      const code = await vscode.window.showInputBox({ prompt: 'Room code', placeHolder: 'ABC-DEF-234' });
      if (!code) return;
      try {
        const res = await fetch(`${authManager.serverUrl}/api/rooms/by-code/${encodeURIComponent(code)}`, {
          headers: { Authorization: `Bearer ${authManager.getAccessToken()}` }
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as Record<string, string>;
          throw new Error(body.message || body.error || `Room lookup failed (HTTP ${res.status})`);
        }
        const data = (await res.json()) as RoomByCodeResponse;
        await roomConnection.connect(data.room.id);
      } catch (err) {
        vscode.window.showErrorMessage(`Could not join room: ${(err as Error).message}`);
      }
    }),

    vscode.commands.registerCommand('codeorbit.leaveRoom', () => {
      roomConnection.disconnectRoom();
    }),

    vscode.commands.registerCommand('codeorbit.copyRoomCode', async () => {
      const code = roomConnection.getState()?.room.code;
      if (!code) return;
      await vscode.env.clipboard.writeText(code);
      vscode.window.showInformationMessage('Room code copied to clipboard.');
    }),

    vscode.commands.registerCommand('codeorbit.newFile', async () => {
      const state = roomConnection.getState();
      if (!state) return;
      const path = await vscode.window.showInputBox({ prompt: 'New file path', placeHolder: 'src/index.js' });
      if (!path) return;
      try {
        await vscode.workspace.fs.writeFile(uriFor(state.roomId, path), new Uint8Array());
        const doc = await vscode.workspace.openTextDocument(uriFor(state.roomId, path));
        await vscode.window.showTextDocument(doc);
      } catch (err) {
        vscode.window.showErrorMessage((err as Error).message);
      }
    }),

    // A folder has no server-side existence of its own (see
    // codeOrbitFileSystemProvider.ts's class doc) — creating an otherwise-
    // empty one means creating a placeholder file inside it, the same
    // convention git itself uses; fileTreeProvider.ts hides this specific
    // filename from view.
    vscode.commands.registerCommand('codeorbit.newFolder', async () => {
      const state = roomConnection.getState();
      if (!state) return;
      const path = await vscode.window.showInputBox({ prompt: 'New folder path', placeHolder: 'src/components' });
      if (!path) return;
      try {
        await vscode.workspace.fs.writeFile(uriFor(state.roomId, `${path.replace(/\/+$/, '')}/.gitkeep`), new Uint8Array());
      } catch (err) {
        vscode.window.showErrorMessage((err as Error).message);
      }
    }),

    vscode.commands.registerCommand('codeorbit.renameFile', async (element?: FileTreeElement) => {
      const state = roomConnection.getState();
      if (!state || !element || element.kind !== 'file') return;
      const newPath = await vscode.window.showInputBox({ prompt: 'New path', value: element.path });
      if (!newPath || newPath === element.path) return;
      try {
        await vscode.workspace.fs.rename(uriFor(state.roomId, element.path), uriFor(state.roomId, newPath));
      } catch (err) {
        vscode.window.showErrorMessage((err as Error).message);
      }
    }),

    vscode.commands.registerCommand('codeorbit.deleteFile', async (element?: FileTreeElement) => {
      const state = roomConnection.getState();
      if (!state || !element || element.kind !== 'file') return;
      const confirmed = await vscode.window.showWarningMessage(
        `Delete ${element.path}? This cannot be undone.`,
        { modal: true },
        'Delete'
      );
      if (confirmed !== 'Delete') return;
      try {
        await vscode.workspace.fs.delete(uriFor(state.roomId, element.path));
      } catch (err) {
        vscode.window.showErrorMessage((err as Error).message);
      }
    }),

    vscode.commands.registerCommand('codeorbit.deleteFolder', async (element?: FileTreeElement) => {
      const state = roomConnection.getState();
      if (!state || !element || element.kind !== 'dir') return;
      const confirmed = await vscode.window.showWarningMessage(
        `Delete folder "${element.relativePath}" and everything inside it? This cannot be undone.`,
        { modal: true },
        'Delete'
      );
      if (confirmed !== 'Delete') return;
      try {
        await vscode.workspace.fs.delete(uriFor(state.roomId, element.relativePath), { recursive: true, useTrash: false });
      } catch (err) {
        vscode.window.showErrorMessage((err as Error).message);
      }
    }),

    vscode.commands.registerCommand('codeorbit.refreshFiles', () => {
      // Tree providers already refresh reactively on state/file-tree events —
      // this command exists only for the view/title refresh icon's affordance.
    }),

    vscode.commands.registerCommand('codeorbit.openTerminal', () => openRoomTerminal(roomConnection)),
    vscode.commands.registerCommand('codeorbit.stopTerminal', () => stopRoomTerminal(roomConnection))
  );
}
