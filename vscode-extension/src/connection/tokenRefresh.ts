import * as vscode from 'vscode';
import { AuthManager } from '../auth/authManager';
import { RoomConnection } from './roomConnection';

// Access tokens expire in 15 minutes (server/src/config.js). The web client
// only refreshes once at page load, which is fine for a browser tab; a VS Code
// window routinely stays open for hours, so this proactively re-mints a token
// well before it expires and hands the update to any live socket connection.
const REFRESH_INTERVAL_MS = 10 * 60_000;

export class TokenRefreshScheduler implements vscode.Disposable {
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly authManager: AuthManager,
    private readonly roomConnection: RoomConnection,
    private readonly output: vscode.OutputChannel
  ) {}

  start(): void {
    this.stop();
    this.timer = setInterval(() => void this.tick(), REFRESH_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  dispose(): void {
    this.stop();
  }

  private async tick(): Promise<void> {
    if (!this.authManager.isAuthenticated()) return;
    try {
      await this.authManager.refresh();
      this.roomConnection.applyRefreshedToken();
    } catch (err) {
      this.output.appendLine(`[codeorbit] proactive token refresh failed: ${(err as Error).message}`);
    }
  }
}
