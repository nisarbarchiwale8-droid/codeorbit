import * as vscode from 'vscode';
import { AuthUser, LoginResponse } from '../connection/protocolTypes';

const REFRESH_TOKEN_KEY = 'codeorbit.refreshToken';
const USER_STATE_KEY = 'codeorbit.user';

// Owns the session: refresh token in SecretStorage (OS keychain), access token
// in memory only, user profile cached in globalState (not secret). Mirrors how
// the web client's AuthContext treats these, just using VS Code's secure
// storage instead of localStorage.
export class AuthManager {
  private accessToken: string | null = null;
  private user: AuthUser | null = null;
  private readonly onAuthChangedEmitter = new vscode.EventEmitter<AuthUser | null>();
  readonly onAuthChanged = this.onAuthChangedEmitter.event;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.user = context.globalState.get<AuthUser>(USER_STATE_KEY) ?? null;
  }

  get serverUrl(): string {
    const configured = vscode.workspace.getConfiguration('codeorbit').get<string>('serverUrl', 'http://localhost:4000');
    return configured.replace(/\/+$/, '');
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  getUser(): AuthUser | null {
    return this.user;
  }

  isAuthenticated(): boolean {
    return Boolean(this.accessToken && this.user);
  }

  // Called once on activation — restores a session from a previously stored
  // refresh token without re-prompting for credentials across VS Code restarts.
  async restoreSession(): Promise<boolean> {
    const refreshToken = await this.context.secrets.get(REFRESH_TOKEN_KEY);
    if (!refreshToken) return false;
    try {
      await this.refresh(refreshToken);
      return true;
    } catch {
      // Stale/expired refresh token — clear it so we don't keep retrying a dead credential.
      await this.context.secrets.delete(REFRESH_TOKEN_KEY);
      return false;
    }
  }

  async login(email: string, password: string): Promise<void> {
    const res = await fetch(`${this.serverUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as Record<string, string>;
      throw new Error(body.message || body.error || `Login failed (HTTP ${res.status})`);
    }
    const data = (await res.json()) as LoginResponse;
    await this.applySession(data);
  }

  // Re-mints an access token from a refresh token — used both at startup
  // (restoreSession) and periodically (tokenRefresh.ts), since a VS Code window
  // routinely stays open far longer than the access token's 15-minute TTL,
  // unlike a browser tab which the web client only refreshes once at load.
  async refresh(refreshToken?: string): Promise<void> {
    const token = refreshToken ?? (await this.context.secrets.get(REFRESH_TOKEN_KEY));
    if (!token) throw new Error('No refresh token available.');
    const res = await fetch(`${this.serverUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: token })
    });
    if (!res.ok) throw new Error(`Session refresh failed (HTTP ${res.status})`);
    const data = (await res.json()) as LoginResponse;
    await this.applySession(data);
  }

  async logout(): Promise<void> {
    this.accessToken = null;
    this.user = null;
    await this.context.secrets.delete(REFRESH_TOKEN_KEY);
    await this.context.globalState.update(USER_STATE_KEY, undefined);
    await vscode.commands.executeCommand('setContext', 'codeorbit.authenticated', false);
    this.onAuthChangedEmitter.fire(null);
  }

  private async applySession(data: LoginResponse): Promise<void> {
    this.accessToken = data.accessToken;
    this.user = data.user;
    await this.context.secrets.store(REFRESH_TOKEN_KEY, data.refreshToken);
    await this.context.globalState.update(USER_STATE_KEY, data.user);
    await vscode.commands.executeCommand('setContext', 'codeorbit.authenticated', true);
    this.onAuthChangedEmitter.fire(data.user);
  }
}
