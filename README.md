# Aura — Interactive 3D Mermaid AI Companion

Status: **M2 done.** The scene, camera and UI run in the browser with a stand-in character.
Voice conversation (M3) and the real Aura asset (M4) are not built yet.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static build in dist/
```

Controls: drag to orbit, scroll or pinch to zoom, double-click Aura to recenter. Click pearls to
give them to her and click the seabed to send her there. Keys: **T**alk, **F**eed, **P**lay,
**E**xplore, **R**est, Esc to stop, 1–7 for camera presets, H to hide the UI, M for memory,
`,` for settings.

What M2 includes:
- **Scene:** seabed, coral garden, kelp, seagrass, nacre palace, treasure grotto, resting
  chamber, fish schools, caustics, god rays, marine snow, bubbles and bloom.
- **Camera:** third-person orbit and zoom with collision, auto-follow, and 7 presets.
- **UI:** needs meters, the Talk/Feed/Play/Explore/Rest dock, an explore menu, a memory panel
  and a settings panel.
- **Needs:** hunger, energy, happiness and trust, saved in the browser. Time keeps passing
  while the app is closed.
- **Memory:** visits, interaction history and gifted pearls, saved in the browser.
- **Stand-in Aura:** tail propulsion, hair physics, blinking, gaze, gestures, and the feed,
  dance, rest, explore, gift and shell-game behaviours.

QA: `qa/m2-results.md` (19/19 automated checks, with screenshots).
The Talk box doesn't invent replies. It says plainly that conversation arrives in M3.

Aura is a realistic fantasy mermaid in an underwater world. You talk to her through the
microphone (speech-to-text → LLM → text-to-speech). She speaks with lip-sync and gestures,
acts out commands such as swimming, dancing, feeding and resting, has needs (hunger,
energy, happiness, trust), and remembers you between sessions.

## Why the GPU steps are still pending

The production pipeline needs a GPU machine with `~/AGENTS.md` and the `abacus-gpu` CLI.
The cloud sessions so far had neither and no GPU, so no generated assets, concept images,
recordings or AI output exist yet. Nothing here claims they do. Every step that needs the
GPU says so, and real `abacus-gpu` commands should be copied in from `~/AGENTS.md` on that
machine.

## Documents

| Doc | Contents |
|---|---|
| [docs/01-art-direction.md](docs/01-art-direction.md) | Visual target, style rules, the 10 concept-image briefs |
| [docs/02-architecture.md](docs/02-architecture.md) | Runtime stack, modules, data flow, deployment |
| [docs/03-asset-pipeline.md](docs/03-asset-pipeline.md) | Concept → image-to-3D → Blender retopo/rig/animate → glTF |
| [docs/04-ai-voice-pipeline.md](docs/04-ai-voice-pipeline.md) | STT → LLM → TTS, intent/command schema, lip-sync, interruptions |
| [docs/05-behavior-and-systems.md](docs/05-behavior-and-systems.md) | Animation state machine, needs, memory, camera, UI |
| [docs/06-qa-plan.md](docs/06-qa-plan.md) | Concept-match reviews, 15+ voice commands, interaction and memory tests |
| [docs/07-delivery.md](docs/07-delivery.md) | Deployment, 35 s trailer, 30 s raw recording, GPU workload report |
| [docs/08-milestones.md](docs/08-milestones.md) | Phased plan, blockers, open decisions |
| [references/README.md](references/README.md) | Where the concept images go and how they're named |
