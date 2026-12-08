# 07 — Delivery

## Public deployment
Client on a CDN over HTTPS. Backend behind a rate limiter with a cost cap per session.
Health-check endpoint and uptime monitoring. Put the public URL in the README once it is
live.

## 35-second cinematic trailer (recorded from the real application)
Capture with a deterministic camera path and the in-app cinematic mode (UI hidden except
where shown), recorded in-engine with the `abacus-gpu` render/record command or
`MediaRecorder` at 60 fps, then edited with ffmpeg. Every frame must come from the real app.
| Time | Shot | Content |
|---|---|---|
| 0–4 s | `sanctuary_wide` push-in | god rays, fish, palace reveal |
| 4–9 s | `swim_side` tracking | Aura swims through the coral |
| 9–15 s | medium close-up, UI on | a real voice question → her spoken reply with lip-sync |
| 15–20 s | orbit | "Dance for me" → dance |
| 20–25 s | `feeding_top` | Feed → catch → eat |
| 25–31 s | portrait, UI on | new session: "Welcome back, Sam…" (memory) |
| 31–35 s | `hero_low` | rises toward the light, title card "Aura" |
Audio: Aura's real TTS lines, ambient underwater sound, a licensed or original music bed.

## 30-second uninterrupted real-interaction recording
A single take, no cuts: screen plus system audio plus the mic. Shows a user speaking at
least 3 commands with live responses. Saved raw, alongside a timestamped log of the STT,
LLM and TTS requests for the take.

## GPU workload summary
Generated from `gpu-log.jsonl`: job type, model, GPU, wall-clock seconds, count. Covers
concept images, image-to-3D, texture work, Cycles bakes, motion generation, and inference
(STT, TTS, alignment) during QA and recording. Report only logged jobs.

## Deliverables checklist
- [ ] `references/01–10` concept images plus sidecars
- [ ] public URL
- [ ] `delivery/aura-trailer-35s.mp4`
- [ ] `delivery/aura-interaction-30s-raw.mp4` plus request log
- [ ] `delivery/gpu-workload.md`
- [ ] `qa/results.md` plus `qa/compare/`
