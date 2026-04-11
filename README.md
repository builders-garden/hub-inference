# Hub Inference

P2P local inference system for coworking hubs. Members connect via an Electron app to GPU providers over Hyperswarm, with per-member auth and token quotas.

## Architecture

```
[Auth API]  ← login, quotas, model registry
     │
[Electron App] ──P2P──→ [GPU Provider: Llama 3.2 1B]  (chat)
[Electron App] ──local─→ [Whisper Tiny]                (speech-to-text)
```

- **Provider** — GPU machine running a model, serves inference over P2P
- **Auth API + CLI** — member accounts, invite codes, token quotas
- **Electron App** — chat UI with markdown rendering, voice dictation + local OpenAI-compatible API (`localhost:11434`)

Whisper speech-to-text runs locally on the member's machine (the SDK does not support delegated transcription). LLM chat models are delegated to GPU providers over P2P.

## Prerequisites

- Node.js 22+
- macOS 14+ (arm64) or Linux with Vulkan support

## Install

```bash
cd hub-inference
npm install
```

## Running

You need three pieces running. Use separate terminal tabs/windows.

### 1. Auth API (Terminal 1)

```bash
cd hub-inference/packages/auth-api

# First time only — initialize the database
node src/cli.js init

# Start the server
node src/cli.js start
# Auth API listening on 0.0.0.0:3000
```

### 2. GPU Provider (Terminal 2)

Pick a topic hex string (any 64-char hex, shared between provider and consumers):

```bash
cd hub-inference/packages/provider

# LLM provider
node provider.js 66646f696865726f6569686a726530776a66646f696865726f6569686a726530
# Prints: Public Key: <provider-public-key>
```

Copy the printed public key for the next step.

### 3. Register Model + Create Invite (Terminal 1)

```bash
cd hub-inference/packages/auth-api

# Register the LLM model
node src/cli.js model add llama-3.2-1b \
  66646f696865726f6569686a726530776a66646f696865726f6569686a726530 \
  <provider-public-key>

# Register the Whisper model (runs locally, but needs a registry entry).
# Use placeholder values for topic and public key:
node src/cli.js model add whisper-tiny \
  0000000000000000000000000000000000000000000000000000000000000000 \
  0000000000000000000000000000000000000000000000000000000000000000

# Generate an invite code with 50k token quota
node src/cli.js member invite --api http://127.0.0.1:3000 --quota 50000
# Prints: Invite code: <code>
```

### 4. Electron App (Terminal 3)

```bash
cd hub-inference/packages/desktop

npm run dev
```

- First time: use **Join with invite**, paste the invite code, fill in your details
- After that: use **Log in** with your email and password

When a Whisper model is registered, a microphone button appears in the chat input. Hold it to record, release to transcribe — the transcribed text is inserted into the input field. Transcription runs locally on your machine.

Chat responses are rendered as markdown (with GFM support for tables, strikethrough, etc.) and include performance stats (time-to-first-token, tokens/sec).

### 5. Use the Local API

While the Electron app is running, any tool can hit the OpenAI-compatible API:

```bash
# List models
curl http://localhost:11434/v1/models

# Chat completion
curl http://localhost:11434/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"llama-3.2-1b","messages":[{"role":"user","content":"Hello!"}]}'

# Streaming
curl http://localhost:11434/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"llama-3.2-1b","messages":[{"role":"user","content":"Hello!"}],"stream":true}'
```

Point VS Code Continue, LangChain, or any OpenAI-compatible tool to `http://localhost:11434/v1`.

## Admin CLI Reference

All commands accept `--db <path>` to specify the database file (defaults to `./hub.db`).

```bash
hub-admin init                                    # Initialize database
hub-admin start [--port 3000] [--host 0.0.0.0]    # Start Auth API server

hub-admin model add <name> <topic-hex> <pub-key>  # Register a model
hub-admin model list                               # List registered models
hub-admin model remove <name>                      # Remove a model

hub-admin member invite --api <url> [--quota N]    # Generate invite code + QR
hub-admin member list                              # List members + usage
hub-admin member set-quota <member-id> <tokens>    # Set token quota
```

## Project Structure

```
hub-inference/
├── packages/
│   ├── provider/          # GPU machine provider script
│   │   ├── provider.js
│   │   └── qvac.config.json
│   ├── auth-api/          # Auth API + Admin CLI
│   │   ├── src/
│   │   │   ├── server.js  # Fastify REST API
│   │   │   ├── cli.js     # hub-admin CLI
│   │   │   ├── db.js      # SQLite schema + queries
│   │   │   ├── auth.js    # JWT helpers
│   │   │   └── invite.js  # Invite code + QR generation
│   │   └── test/          # Vitest tests
│   └── desktop/           # Electron member app
│       └── src/
│           ├── main/      # SDK consumer, local API, IPC handlers
│           ├── preload/   # IPC bridge
│           └── renderer/  # React chat UI
└── package.json           # Workspace root
```