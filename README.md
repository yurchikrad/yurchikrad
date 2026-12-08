# Aura — Interactive 3D Mermaid AI Companion

Status: **planning**. Only the plans exist so far; nothing has been built.

Aura is a realistic fantasy mermaid in an underwater world. You talk to her through the
microphone (speech-to-text → LLM → text-to-speech). She speaks with lip-sync and gestures,
acts out commands such as swimming, dancing, feeding and resting, has needs (hunger,
energy, happiness, trust), and remembers you between sessions.

## Why this is plans only

The production pipeline needs a GPU machine with `~/AGENTS.md` and the `abacus-gpu` CLI.
The cloud session that wrote these plans had neither and no GPU, so no assets, renders,
recordings or AI output were made. Nothing here claims they were. Every step that needs the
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
