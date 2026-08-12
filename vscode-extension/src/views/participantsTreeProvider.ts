import * as vscode from 'vscode';
import { RoomConnection } from '../connection/roomConnection';
import { RosterEntry } from '../connection/protocolTypes';

const ROLE_LABEL: Record<string, string> = { admin: 'Admin', editor: 'Editor', viewer: 'Viewer' };

// VS Code's ThemeColor only covers predefined theme tokens, not arbitrary
// per-user hex colors — a small generated-SVG data URI is the pragmatic way
// to reproduce the roster's per-user color badges (client/src/components/Roster.jsx).
function colorIconUri(color: string): vscode.Uri {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="6" fill="${color}"/></svg>`;
  const base64 = Buffer.from(svg, 'utf8').toString('base64');
  return vscode.Uri.parse(`data:image/svg+xml;base64,${base64}`);
}

// Read-only — sourced from roster:update via RoomConnection's state.
export class ParticipantsTreeProvider implements vscode.TreeDataProvider<RosterEntry> {
  private readonly onDidChangeTreeDataEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.onDidChangeTreeDataEmitter.event;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly roomConnection: RoomConnection) {
    this.disposables.push(roomConnection.onStateChanged(() => this.onDidChangeTreeDataEmitter.fire()));
  }

  getTreeItem(element: RosterEntry): vscode.TreeItem {
    // Computed live rather than trusting element.inVoice: voice:join/leave
    // only ever broadcast voice:state, not a full roster:update, so a roster
    // entry's own inVoice field can go stale between full roster refreshes.
    const inVoice = this.roomConnection.getState()?.voiceUserIds.includes(element.userId) ?? false;
    const label = inVoice ? (element.speaking ? `${element.name} 🔊` : `${element.name} 🎙️`) : element.name;
    const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
    const badges = [ROLE_LABEL[element.role] ?? element.role];
    if (element.forceMuted) badges.push('muted by admin');
    else if (inVoice && element.selfMuted) badges.push('self-muted');
    if (element.voiceRevoked) badges.push('voice revoked');
    item.description = badges.join(' · ');
    item.iconPath = colorIconUri(element.color);
    return item;
  }

  getChildren(): RosterEntry[] {
    return this.roomConnection.getState()?.roster ?? [];
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
