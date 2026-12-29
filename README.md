# CodeOrbit

**Real-time collaborative coding, actually governed.**

CodeOrbit is a self-hostable, open-source platform where multiple people edit the same multi-file project at once, talk over a built-in voice channel, and get AI copilot help — all inside one session where an administrator's authority is *enforced by the server*, not just hidden behind disabled buttons in the UI.

It runs identically in the browser and inside a real Visual Studio Code extension, and it starts with zero configuration: no database, no API keys, and no cloud account required to try it.

![CodeOrbit landing page](docs/screenshots/landing.png)

## Why this exists

Most collaborative editors either give every participant identical, permanent write access, or they enforce permissions only in the client — meaning a modified client (or a raw WebSocket message) can bypass the restriction entirely. CodeOrbit re-authorises *every single event* — every keystroke, every voice action, every AI request — on the server, against the participant's current role, on every event. A revoked permission takes effect on the next keystroke, from any client, with no reconnection required.

## Features

- **Multi-file real-time editing** — a CRDT (Yjs) syncs an entire project tree, not just one buffer, with no lost updates under concurrent edits.
- **Server-enforced roles & breakout groups** — admin / editor / viewer, live role changes, and the ability to split a room's files across sub-groups without splitting the session.
- **Built-in voice channel** — WebRTC audio with speaking rights granted, muted, and revoked through the same authenticated signalling gateway, so a mute is enforced, not just displayed.
- **AI Copilot** — contextual completion, explanation, and diagnosis, plus a multi-turn agent that can propose multi-file edits. Every suggestion is advisory: nothing touches the shared project until a human with edit rights accepts it. Works with AWS Bedrock, Anthropic, or Groq.
- **Learning Mode — an AI-tutored course, not an answer machine** — a teacher turns on a structured, chapter-by-chapter syllabus (JavaScript, Python, Java, C, C++, C#, Go, Rust, PHP, Ruby, SQL — 11 courses, 5 chapters each). Students write the code themselves and it's graded by real execution against hidden tests. The AI tutor gives hints only and structurally cannot write into their code; a chapter unlocks only after they pass every test *and* explain their solution in their own words. Teachers see per-student progress — never the code itself.
- **Sandboxed execution & test grading** — run the shared project or grade it against instructor-defined test cases in an isolated sandbox (Piston).
- **Live app hosting & a remote terminal** — for the admin, with the tiered trust model stated plainly in the UI.
- **Session replay & GitHub export** — scrub back to any point in a room's history, or export it as a real, per-author Git commit sequence.
- **A native VS Code extension** — joins the same room over the same protocol, with a virtual workspace that never touches your local disk.
- **A platform admin console** — for whoever runs the deployment, scoped strictly to metadata; it can suspend a user or force-close a room, but it structurally cannot read anyone's code.

![Live multi-user editing with remote cursor presence](docs/screenshots/editor-collab.png)

![AI Copilot generating a project-aware explanation](docs/screenshots/ai-copilot.png)

## Quickstart — self-hosted, zero config

```bash
git clone https://github.com/<your-username>/codeorbit.git
cd codeorbit
npm install
npm run dev
```

That's it. No `.env` file, no database, and no API key are required to run it — it falls back to a local JSON file store, and every feature that needs a database, storage bucket, or third-party account degrades to "not configured" instead of crashing. Open `http://localhost:5173`, register an account, and create a room.

To turn on optional features, copy `server/.env.example` to `server/.env` and fill in only the pieces you want:

| Feature | Needs |
|---|---|
| Persistent, multi-instance storage | `MONGODB_URI` |
| AI Copilot | one of `AWS_BEDROCK_REGION`, `ANTHROPIC_API_KEY`, or a Groq key |
| Sandboxed run/grade | a reachable [Piston](https://github.com/engineer-man/piston) instance |
| GitHub history export | nothing extra — connect a repo from the room's admin panel |

![Room administration panel](docs/screenshots/admin-panel.png)

## Deploy for free on Render

[`render.yaml`](render.yaml) describes one free Render web service that runs the server and serves the built site from the same address.

1. Create a free MongoDB Atlas cluster. Under Network Access, allow `0.0.0.0/0`, because Render's free plan has no fixed address. Copy the connection string.
2. In Render, choose **New → Blueprint** and pick this repository. Paste `MONGODB_URI`, and `GROQ_API_KEY` and/or `GEMINI_API_KEY`, into the form Render shows.
3. Optionally, from your own computer, run `node server/scripts/atlas-setup.js you@example.com`. It copies the Study Path lessons already written locally into Atlas, and makes that account a super admin. Register the account on the live site first.

Limits of the free plan:
- The service sleeps after 15 minutes without visitors, and the next visit waits about a minute.
- The Run button needs a Piston code runner, which can't run on Render. Set `PISTON_API_URL` if you have one somewhere else.
- The integrated terminal and Live App Hosting are switched off (`ENABLE_HOST_EXEC=false`). They run commands on the server itself, and any user who creates a room is that room's admin.

## Project layout

```
server/            Node.js + Express + Socket.IO backend
client/            React + Monaco web client
vscode-extension/  Real VS Code extension (not a webview wrapper)
admin-app/         Platform administration console (super-admin only)
desktop/           Optional Electron desktop shell around the web client
deploy/            Scripts for a single-VM AWS deployment (nginx + Let's Encrypt)
```

Run everything at once with `npm run dev`, or see each package's own README/scripts for running it in isolation. `TECHNICAL_DOCUMENTATION.md` at the repo root is a deep, file-by-file walkthrough of the architecture, the CRDT synchronisation model, the permission system, and the security posture — start there if you want to understand *why* something is built the way it is before changing it.

## Contributing

Issues and pull requests are welcome. This started as a college major project and is still evolving — see `TECHNICAL_DOCUMENTATION.md` for known limitations and the roadmap. If you're picking up your first issue, the honestly-documented gaps in that file's Security and Known Limitations sections are a good place to look for something real to fix.

## License

MIT — see [LICENSE](LICENSE). Use it, fork it, ship it.
