import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env loader — real environment variables always win.
const envFile = path.join(serverRoot, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

// CLIENT_ORIGIN may be a comma-separated list — the super-admin app
// (admin-app/) is a second, genuinely separate frontend needing its own
// origin allowed. Only the Express REST CORS (index.js) uses the full list;
// the Socket.IO gateway's CORS stays single-origin (clientOrigins[0]) since
// admin-app never opens a socket — it has no reason to share that trust
// boundary with the room-editing client.
const clientOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim());

export const config = {
  port: Number(process.env.PORT || 4000),
  clientOrigin: clientOrigins[0],
  clientOrigins,
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  // Symmetric key for encrypting secrets we must later decrypt (a GitHub PAT,
  // e.g.) — unlike passwordHash, which never needs recovering. Empty means
  // "not configured": GitHub export reports unavailable rather than the
  // server crashing or storing a token in plaintext. Generate with
  // `openssl rand -hex 32`.
  encryptionKey: process.env.ENCRYPTION_KEY || '',
  accessTokenTtl: '15m',
  refreshTokenTtl: '7d',
  mongoUri: process.env.MONGODB_URI || '',
  redisUrl: process.env.REDIS_URL || '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  aiModel: process.env.AI_MODEL || 'claude-opus-4-8',
  // Bedrock hosts Claude models under AWS's own credential chain (IAM role on
  // EC2, or the local aws CLI's credentials for dev) — no API key to store.
  // Empty region means "not configured"; never defaults to a region on its own,
  // so a machine with ambient AWS credentials but no explicit opt-in doesn't
  // silently start routing AI requests through Bedrock.
  awsBedrockRegion: process.env.AWS_BEDROCK_REGION || '',
  bedrockModel: process.env.BEDROCK_MODEL || 'anthropic.claude-sonnet-4-6',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  pistonApiUrl: process.env.PISTON_API_URL || 'https://emkc.org/api/v2/piston',
  dataDir: path.join(serverRoot, 'data'),
  limits: {
    maxParticipantsPerRoom: Number(process.env.MAX_PARTICIPANTS || 10),
    maxVoicePeers: 6,
    snapshotIntervalMs: 30_000,
    snapshotOpThreshold: 100,
    inactiveRoomTtlMs: 10 * 60_000,
    aiPerUserPerMin: 10,
    aiPerRoomPerMin: 30,
    maxFilesPerRoom: 200,
    runPerUserPerMin: 6,
    runPerRoomPerMin: 20,
    pistonRuntimesCacheMs: 10 * 60_000,
    maxRunProjectChars: 200_000,
    aiAgentMaxTurns: 4,
    aiAgentMaxToolCalls: 20,
    maxAiAgentContextChars: 60_000,
    appHostPortRange: { start: 4100, end: 4199 },
    appHostIdleTtlMs: 15 * 60_000,
    appHostInstallTimeoutMs: 60_000,
    maxReplayLogEntriesPerRoom: 3000,
    aiSummaryPerRoomPerMin: 3,
    aiSummaryMaxContextChars: 20_000,
    maxTestCasesPerRoom: 10,
    maxTestCaseFieldChars: 5000,
    // Deliberately separate from runPerUserPerMin/runPerRoomPerMin: a single
    // grading pass issues up to maxTestCasesPerRoom sequential Piston calls,
    // which would exhaust the Run button's much lower budget on the first click.
    gradingRunsPerUserPerMin: 20,
    gradingRunsPerRoomPerMin: 60,
    maxBreakoutGroups: 8,
    terminalIdleTtlMs: 15 * 60_000,
    maxHostCommandChars: 500,
    // A replay-log gap larger than this starts a new export commit bucket
    // (see server/src/services/gitExport.js) — a heuristic stand-in for the
    // "edit session" boundaries the app doesn't actually record.
    gitExportBucketGapMs: 10 * 60_000,
    // Safety cap on commits per export — bounds worst-case export time/size
    // for a room with unusually fragmented history, not a normal ceiling.
    gitExportMaxBuckets: 500,
    gitExportPerRoomPerMin: 2
  }
};

export const SUPPORTED_LANGUAGES = [
  'javascript', 'typescript', 'python', 'java', 'c', 'cpp', 'csharp',
  'go', 'rust', 'php', 'ruby', 'sql', 'html', 'css', 'json', 'markdown', 'plaintext'
];
