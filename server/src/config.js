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
// On Render, RENDER_EXTERNAL_URL (set by Render itself) is the app's own public
// https URL, so a single-service deploy works without setting CLIENT_ORIGIN.
const clientOrigins = (process.env.CLIENT_ORIGIN || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173')
  .split(',').map((s) => s.trim());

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
  // Azure AI Foundry's Claude deployments speak Anthropic's own Messages API
  // wire protocol (x-api-key auth, anthropic-version header, identical
  // request/response JSON) at a per-resource endpoint — a genuinely different
  // credential/account from a console.anthropic.com key, so it's its own
  // config block, not folded into anthropicApiKey above. Endpoint should be
  // the resource root (e.g. https://<resource>.services.ai.azure.com/anthropic)
  // — trailing /v1/messages is stripped defensively in ai.js if present, so
  // either form works.
  azureFoundryEndpoint: process.env.AZURE_FOUNDRY_ENDPOINT || '',
  azureFoundryApiKey: process.env.AZURE_FOUNDRY_API_KEY || '',
  azureFoundryModel: process.env.AZURE_FOUNDRY_MODEL || 'claude-opus-5',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  // "-latest" alias rather than a dated version string, deliberately: Google
  // periodically retires specific model ids for new API keys (confirmed live
  // against this account — gemini-2.5-flash was already blocked). Flash, not
  // Pro: also confirmed live — this key's free-tier quota for the Pro model
  // is a hard 0 (RESOURCE_EXHAUSTED, "limit: 0"), not a refillable rate
  // limit, while Flash actually has real free-tier quota. Upgrading to Pro
  // later just means setting GEMINI_MODEL once billing is enabled.
  geminiModel: process.env.GEMINI_MODEL || 'gemini-flash-latest',
  // Bedrock hosts Claude models under AWS's own credential chain (IAM role on
  // EC2, or the local aws CLI's credentials for dev) — no API key to store.
  // Empty region means "not configured"; never defaults to a region on its own,
  // so a machine with ambient AWS credentials but no explicit opt-in doesn't
  // silently start routing AI requests through Bedrock.
  awsBedrockRegion: process.env.AWS_BEDROCK_REGION || '',
  bedrockModel: process.env.BEDROCK_MODEL || 'anthropic.claude-sonnet-4-6',
  groqApiKey: process.env.GROQ_API_KEY || '',
  // llama-3.3-70b-versatile was the original default — confirmed retired
  // from Groq's model list (queried live: no longer appears at all, not even
  // deprecated-with-warning). gpt-oss-120b is OpenAI's own open-weight model,
  // hosted on Groq's inference, with strong tool-calling support — matters
  // here since this provider needs to drive the same write_file/edit_file/
  // delete_file tool loop every other provider does.
  groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
  // A self-hosted model server (Ollama by default, or anything else exposing
  // an OpenAI-compatible /v1/chat/completions endpoint) — e.g. a GPU EC2 box
  // running Qwen2.5-Coder or a Nemotron variant. Empty base URL means "not
  // configured", same convention as the other providers.
  localAiBaseUrl: process.env.LOCAL_AI_BASE_URL || '',
  localAiModel: process.env.LOCAL_AI_MODEL || '',
  localAiApiKey: process.env.LOCAL_AI_API_KEY || '',
  pistonApiUrl: process.env.PISTON_API_URL || 'https://emkc.org/api/v2/piston',
  // The integrated terminal and Live App Hosting run commands directly on this
  // server with its own privileges — and any user who creates a room is that
  // room's admin. On a public host that would let a stranger read this
  // server's environment (database URI, API keys, JWT secret), so both are off
  // on Render (which sets RENDER=true) unless ENABLE_HOST_EXEC=true says
  // otherwise. Local and self-hosted runs keep them on by default.
  hostExec: process.env.ENABLE_HOST_EXEC
    ? process.env.ENABLE_HOST_EXEC === 'true'
    : !process.env.RENDER,
  dataDir: path.join(serverRoot, 'data'),
  limits: {
    maxParticipantsPerRoom: Number(process.env.MAX_PARTICIPANTS || 10),
    maxVoicePeers: 6,
    snapshotIntervalMs: 30_000,
    snapshotOpThreshold: 100,
    inactiveRoomTtlMs: 10 * 60_000,
    aiPerUserPerMin: 20,
    aiPerRoomPerMin: 60,
    maxFilesPerRoom: 200,
    runPerUserPerMin: 6,
    runPerRoomPerMin: 20,
    pistonRuntimesCacheMs: 10 * 60_000,
    maxRunProjectChars: 200_000,
    // Widened from the original 4 turns / 20 tool calls / 60k context so a
    // single request can scaffold a genuinely multi-file site (many
    // components, styles, config files) in one pass instead of stopping
    // partway through. Cost scales with these: raising them means more
    // tokens billed per request on a paid provider (Bedrock/Anthropic).
    aiAgentMaxTurns: 12,
    aiAgentMaxToolCalls: 60,
    maxAiAgentContextChars: 100_000,
    aiAgentMaxOutputTokens: 8192,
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
