# 08 — Milestones, blockers and open decisions

## Blockers (as of 2026-12-08)
1. **GPU machine.** It needs `~/AGENTS.md` and the `abacus-gpu` CLI, and neither was in the
   cloud session. Run the build from a session on that machine (Claude Desktop app or
   `claude remote-control` in the project folder).
2. **Inference keys or models.** An LLM API key, plus the STT/TTS models (local on the GPU
   or hosted).
3. **Hosting accounts.** A CDN host for the client and a host for the backend (GPU or CPU).

## Phases
| Phase | Output | Needs GPU |
|---|---|---|
| M0 | Read AGENTS.md, fill in the real `abacus-gpu` commands in 03/04/07 | yes (the machine) |
| M1 | 10 concept images in `references/`, art sign-off | yes |
| M2 ✅ | Engine skeleton: scene, camera, UI dock, needs, memory, stand-in character. Done 2026-12-08; see `qa/m2-results.md` | no |
| M3 | Voice loop: mic, VAD, STT → LLM tools → TTS, barge-in, text fallback | inference |
| M4 | Aura asset: image-to-3D → retopo → textures → rig → blendshapes → clips | yes |
| M5 | Character runtime: animator, lip-sync, face, hair, tail propulsion | no |
| M6 | World build-out: coral, palace, treasure, chambers, fish, caustics, god rays | bakes |
| M7 | QA passes A–F, concept-match fixes until every score is 4 or higher | some |
| M8 | Deploy, trailer, 30 s raw recording, GPU summary | recording |

M2 and the client side of M3 can start without the GPU.

## Open decisions
- STT/TTS: self-hosted on the GPU or hosted APIs (latency, cost, voice quality).
- Backend language (Node or Python). Python is the better fit if the models run locally.
- Hosting provider.
- Who accounts log in with, if any: an anonymous device ID or real sign-in (this changes
  how memory follows a user across devices).
