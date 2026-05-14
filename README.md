# Nika Location Agent

A desktop AI agent that answers natural-language queries about places in Singapore. The LLM runs locally via Ollama — no cloud API keys, no internet required beyond OSM tiles.

Built with Tauri v2 + React TypeScript + deck.gl, using Ollama's tool-calling API to invoke Nominatim (OpenStreetMap) geocoding and render results on an interactive map.

---

## Architecture

```
User types a query
       │
       ▼
  useAgent.ts  ─── manages messages + map state
       │
       ▼
  agent.ts  ─── runAgentLoop
       │
       ├─ POST /api/chat  →  Ollama (local, localhost:11434)
       │       ↓ streaming NDJSON chunks
       │  [ text tokens → UI ]   [ tool_calls in final chunk ]
       │                                    │
       │                          tools/registry.ts
       │                                    │
       │                          nominatim.ts  →  OSM geocoding API
       │                                    │
       │                       truncated JSON → model (next turn)
       │                       full GeoJSON  → map state
       │
       ▼
  MapView  ─── deck.gl ScatterplotLayer, auto-fits viewport to results
```

All agent logic lives in the React/TypeScript frontend. The Rust/Tauri backend is the stock shell with no custom commands — it provides a native desktop window without a browser sandbox.

---

## Model Recommendations

Any Ollama model with tool-calling support works. Tested models:

| Hardware | Recommended model | RAM needed |
|---|---|---|
| Apple Silicon / 16 GB | `qwen2.5:14b` | ~16 GB |
| 8 GB Mac or modern laptop | `qwen2.5:7b` | ~8 GB |
| Older laptop / 8 GB RAM | `qwen2.5:3b` | ~2 GB |
| Very constrained | `qwen2.5:1.5b` | ~1 GB |

`qwen2.5:3b` is the baseline this app was developed and tested on (i7-8650U, 7.5 GB RAM, no GPU). It correctly issues tool calls for location queries in ~10–20 seconds on that hardware.

---

## Setup

**Prerequisites:** [Ollama](https://ollama.com) installed and running, Node.js 18+, Rust toolchain.

```bash
# 1. Pull your chosen model
ollama pull qwen2.5:3b

# 2. Clone and install
git clone <repo>
cd Nika-Take-Home-Assignment
yarn install

# 3. Configure
cp .env.example .env
# Edit .env if you want a different model or Ollama URL

# 4. Run
yarn tauri dev
```

Type a query like `Find ramen near Bugis` and watch the map populate.

---

## Performance Design Notes

This app was built to run on CPU-only hardware. These are concrete decisions that shape the code.

### 1. Minimal context window (`num_ctx: 4096`)

Transformer attention is O(n²) in sequence length. A 4096-token window runs roughly 4× faster per token than 16384. The tool schema + system prompt + a few conversation turns fit comfortably in 4096. This is the single biggest lever on CPU inference speed.

### 2. Output length cap (`num_predict: 512`)

Location queries don't need essay-length answers. Capping generation prevents runaway output on slow hardware. The model answers in a few sentences; this limit is never hit in practice.

### 3. Streaming always on (`stream: true`)

On a machine that takes 20–30 s for a full response, streaming is what makes the app feel alive. The first token renders in ~1 s. A "Thinking…" placeholder appears immediately so the user knows inference started.

### 4. Tool result truncation

Nominatim returns verbose JSON with dozens of address fields per result. Before feeding results back to the model, `registry.ts` strips everything to `{ name, lat, lon, type }` per location. Fewer input tokens = faster second-turn generation.

### 5. Temperature 0.1

Near-deterministic sampling keeps tool-call JSON well-formed. Higher temperatures increase the chance the model deviates from the schema.

### 6. `num_thread: 8`

Explicit thread count matching the CPU's physical core count. Ollama typically auto-detects this, but explicit is more reproducible across machines.

All six options live in a single `OLLAMA_OPTIONS` constant in `src/services/ollama.ts`.

---

## Tool System

Tools are defined as Ollama-compatible JSON schemas in `src/tools/registry.ts`. The only tool is `location_search`, which calls Nominatim with `{ query, near, limit }` arguments.

Adding a new tool: define its JSON schema in `TOOLS` and add an executor in `dispatchTool`. No other changes needed.

---

## Known Limitations

- **Slow on CPU.** First response after a cold start takes 10–30 s on modest hardware. Streaming makes it tolerable.
- **`qwen2.5:3b` occasionally skips tool calls.** Smaller models sometimes respond with direct text instead of invoking `location_search`. Rephrasing the query usually fixes it.
- **Nominatim rate limit.** OSM geocoding is rate-limited to 1 req/s for non-commercial use. Back-to-back queries work fine.
- **Singapore-focused.** The system prompt and default map center assume Singapore. The tool works globally but the LLM framing is local.
