# 02 — Architecture

## Stack
| Layer | Choice | Why |
|---|---|---|
| Renderer | Three.js (WebGL2; WebGPU renderer when available) | Runs in the browser and can be deployed publicly; supports physically based rendering, skinning, morph targets and post effects |
| Build | Vite + TypeScript | Fast development builds; static output |
| Physics and hair | Verlet strand chains (custom) or a GPU-computed hair sim on WebGPU | Real hair physics on a budget |
| Audio | Web Audio API | Microphone capture, voice activity detection, analysing TTS playback for lip-sync |
| Backend | Small Node (Fastify) or Python (FastAPI) service | Keeps API keys server-side; streams the STT/LLM/TTS stages |
| Inference | GPU server via `abacus-gpu` (STT: Whisper-class model; TTS: an expressive neural voice) or hosted APIs | See `04-ai-voice-pipeline.md` |
| LLM | Claude (model chosen when building) | Conversation plus structured commands through tool use |
| Persistence | Server-side SQLite/Postgres per user, with a localStorage cache | Memory that survives across sessions and devices |

## Client modules
```
src/
  main.ts                 boot, renderer, loop
  world/                  sanctuary scene: terrain, coral, palace, treasure, chambers
    caustics.ts           projected animated caustics texture + shader
    godrays.ts            volumetric light (raymarched, half-res)
    particles.ts          marine snow, bubbles (GPU instanced)
    fish.ts               boids schools (instanced, GPU-animated)
    vegetation.ts         kelp/seagrass with vertex-shader sway
  aura/
    character.ts          glTF load, materials (SSS skin, eye, iridescent scale)
    animator.ts           state machine + blend trees (see 05)
    locomotion.ts         path following, tail propulsion, banking
    face.ts               blink, saccades, expression blendshapes
    lipsync.ts            viseme timeline → morph targets
    hair.ts               strand physics
    gestures.ts           additive upper-body layers
  ai/
    voice.ts              mic permission, VAD, streaming to backend, barge-in
    conversation.ts       turn manager, interruption, subtitles
    commands.ts           tool-call → behaviour dispatcher
  sim/
    needs.ts              hunger/energy/happiness/trust
    memory.ts             client side of memory API
  ui/                     dock, meters, listening ring, text fallback, settings
  camera/                 third-person orbit, zoom, collision, cinematic presets
  picking.ts              raycast clickable objects (pearls, food, chests, clam bed)
```

## Turn data flow
1. Microphone audio → voice activity detection (in the browser) → streamed to `/voice`
   (WebSocket).
2. Server: streaming STT → partial transcripts sent back (shown live) → when the user
   finishes talking, the final transcript goes to the LLM with the system prompt, memory
   summary, needs state and world state.
3. The LLM streams text plus tool calls (`swim_to`, `dance`, `wave`, `pick_up`, `explore`,
   `rest`, `eat`, `express`, `remember`).
4. Text is split into sentences → TTS streamed per sentence → audio plus viseme/phoneme
   timings sent back.
5. The client plays the audio, runs lip-sync, and runs the commands on the animator while
   she speaks.
6. If the user starts talking while she speaks (barge-in), the client stops playback, sends
   `cancel`, and the server aborts the LLM and TTS streams.

Latency budget (speech end → first audio): STT final ≤ 300 ms, LLM first sentence ≤ 700 ms,
TTS first chunk ≤ 300 ms, so ≤ 1.3 s total.

## Deployment
- Static client on a CDN (Cloudflare Pages, Vercel or Netlify).
- Backend on a GPU host, or a CPU host that calls hosted inference.
- HTTPS is required (browsers only allow microphone access on secure origins).
- Secrets stay only on the server. Rate limiting and a per-session cost cap protect the
  public deployment.
