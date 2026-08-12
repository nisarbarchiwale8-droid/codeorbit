import * as vscode from 'vscode';
import { RoomConnection, ConnectionStatus } from './connection/roomConnection';

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  disconnected: 'Not connected',
  connecting: 'Connecting…',
  connected: 'Connected',
  reconnecting: 'Reconnecting…',
  error: 'Connection error'
};

export class StatusBarController implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly roomConnection: RoomConnection) {
    this.disposables.push(
      roomConnection.onStatusChanged(() => this.render()),
      roomConnection.onStateChanged(() => this.render())
    );
    this.render();
    this.item.show();
  }

  private render(): void {
    const state = this.roomConnection.getState();
    const status = this.roomConnection.getStatus();
    if (state) {
      this.item.text = `$(broadcast) CodeOrbit: ${state.room.title}`;
      this.item.tooltip = `${STATUS_LABEL[status]} — room code ${state.room.code}`;
      this.item.command = 'codeorbit.copyRoomCode';
    } else {
      this.item.text = '$(circle-slash) CodeOrbit';
      this.item.tooltip = 'Join a CodeOrbit room';
      this.item.command = 'codeorbit.joinRoom';
    }
  }

  dispose(): void {
    this.item.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
