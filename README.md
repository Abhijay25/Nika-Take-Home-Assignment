# Nika Location Agent

A desktop AI agent that answers natural-language queries about places in Singapore. The LLM runs locally via Ollama — no cloud API keys, no accounts, no paid services required. All external data (map tiles, geocoding, POI search) comes from free, open OpenStreetMap APIs that require no registration.

---

## Zero Cloud Dependencies

A reviewer can run this app with:

```bash
ollama pull qwen2.5:3b
git clone <repo> && cd Nika-Take-Home-Assignment
yarn install
cp .env.example .env
yarn tauri dev
```

That is everything. No API keys, no `.env` secrets, no accounts. The four services the app talks to are:

| Service | Purpose | Requires key? |
|---|---|---|
| Ollama | Local LLM inference | No — runs on your machine |
| OpenStreetMap tiles | Base map | No — open raster tiles |
| Nominatim | Area name → coordinates | No — free OSM geocoding API |
| Overpass | POI search (restaurants, bars etc.) | No — free OSM query API |

---

## Model Choice

**`qwen2.5:3b`** was chosen as the baseline model for the following reasons:

- **Tool-calling support** — Qwen 2.5 has reliable structured tool-call output. Many smaller models (Phi-3, older Llama variants) produce malformed JSON or skip tool calls entirely at 3B scale.
- **Size vs. capability balance** — At ~2 GB RAM, it fits comfortably on 8 GB machines with memory left for the OS and app. Larger models (7B+) would page to disk on this hardware, making inference unusably slow.
- **Tested on this hardware** — Developed and verified on an i7-8650U with 7.5 GB RAM and no GPU. Produces correct tool calls in 10–20 seconds on that hardware.

Any Ollama model with tool-calling support works. Recommended by hardware:

| Hardware | Recommended model | RAM needed |
|---|---|---|
| Apple Silicon / 16 GB | `qwen2.5:14b` | ~16 GB |
| 8 GB Mac or modern laptop | `qwen2.5:7b` | ~8 GB |
| Older laptop / 8 GB RAM | `qwen2.5:3b` | ~2 GB |
| Very constrained | `qwen2.5:1.5b` | ~1 GB |

---

## Architecture

```
User types a query
       │
       ▼
  useAgent.ts  ─── owns messages, geoData, isRunning state
       │
       ▼
  agent.ts  ─── runAgentLoop (up to 3 iterations)
       │
       ├─ POST /api/chat  →  Ollama (local, localhost:11434)
       │       ↓ streaming NDJSON chunks
       │  [ text tokens → UI ]   [ tool_calls in final chunk ]
       │                                    │
       │                          tools/registry.ts
       │                                    │
       │              ┌─────────────────────┴──────────────────────┐
       │        location_search                           get_nearby_areas
       │              │                                            │
       │        nominatim.ts                          static SG area list
       │        (area → lat/lon)                      (nearest 3 areas)
       │              │                                            │
       │        overpass.ts  ←─────────────────────────────────────┘
       │        (POI search by cuisine / amenity / activity)
       │              │
       │        truncated JSON → model (next turn)
       │        full GeoJSON  → map state
       │
       ▼
  MapView  ─── deck.gl IconLayer, auto-fits viewport to results
```

All agent logic lives in the React/TypeScript frontend. The Rust/Tauri backend is the stock shell — it provides a native desktop window with no custom commands.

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

# 3. Configure (skip this step if using qwen2.5:3b — it's the default)
cp .env.example .env
# Edit VITE_OLLAMA_MODEL if using a different model e.g. qwen2.5:7b or qwen2.5:14b

# 4. Run
yarn tauri dev
```

Type a query like `Find ramen near Bugis` and watch the map populate.

---

## Performance Design Notes

This app was built to run on CPU-only hardware. These are concrete decisions that shape the code.

### 1. Minimal context window (`num_ctx: 4096`)

Transformer attention is O(n²) in sequence length. A 4096-token window runs roughly 4× faster per token than 16384. The tool schemas, system prompt, and a few conversation turns fit comfortably in 4096. This is the single biggest lever on CPU inference speed.

### 2. Output length cap (`num_predict: 512`)

Location queries don't need essay-length answers. Capping generation prevents runaway output on slow hardware. The model answers in a few sentences — this limit is never hit in practice.

### 3. Streaming always on (`stream: true`)

On a machine that takes 20–30 s for a full response, streaming is what makes the app feel alive. The first token renders in ~1 s. A "Thinking…" placeholder appears immediately so the user knows inference started.

### 4. Tool result truncation

Overpass returns full OSM node data with many fields. Before feeding results back to the model, `registry.ts` strips everything down to `{ name, type, address }` per location. Fewer input tokens means faster second-turn generation.

### 5. Temperature 0.1

Near-deterministic sampling keeps tool-call JSON well-formed. Higher temperatures increase the chance the model deviates from the expected schema.

### 6. Explicit thread count (`num_thread: 8`)

Matches the i7-8650U's logical core count. Ollama typically auto-detects this, but explicit is more reproducible across different machines.

All six options live in a single `OLLAMA_OPTIONS` constant in `src/services/ollama.ts`.

---

## Tool System

Two tools are defined as Ollama-compatible JSON schemas in `src/tools/registry.ts`:

- **`location_search`** — searches for restaurants, bars, cafes, and points of interest using the Nominatim API. Sends the user's query as free text (e.g. `"ramen near Bugis, Singapore"`) and returns results as GeoJSON.
- **`get_nearby_areas`** — when the user asks for more results or wants to expand a search, finds the 3 closest Singapore neighbourhoods to the original area and runs the same search in each using the Overpass API, returning combined results.

Adding a new tool: define its JSON schema in `TOOLS` and add an executor in `dispatchTool`. No other changes needed.

### Note on search APIs

During development, [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) was evaluated as an alternative to Nominatim for `location_search`. Overpass queries OSM data directly by tags (`amenity=restaurant`, `cuisine=japanese` etc.) and returned more consistent category-based results than Nominatim's free-text search. However, Nominatim is used here as specified. `get_nearby_areas` uses Overpass since it requires parallel searches across multiple areas, which Overpass handles more reliably at that scale.

---

## Known Limitations

- **Slow on CPU.** First response after a cold start takes 10–30 s on modest hardware. Streaming makes it tolerable.
- **`qwen2.5:3b` occasionally skips tool calls.** Smaller models sometimes respond with plain text instead of invoking a tool. Rephrasing the query usually fixes it.
- **Overpass rate limits.** The public Overpass API mirrors impose rate limits under heavy load. Searches may occasionally time out — retrying the query works.
- **Singapore-focused.** The system prompt and default map centre assume Singapore. The underlying tools work globally but the LLM framing is local.
