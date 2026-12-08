# 04 — AI and voice pipeline

No response is ever pre-scripted. Every line Aura speaks comes from a live LLM call, and
every audio clip comes from live TTS.

## Speech-to-text
- Client: `getUserMedia` with echo cancellation and noise suppression. A permission
  pre-prompt screen explains why the mic is needed. If permission is denied, the app falls
  back to text input with a visible notice.
- Voice activity detection in the browser (a Silero-VAD ONNX model via onnxruntime-web, or
  energy-based plus the `speechEnd` heuristic) so only speech segments are sent.
- Server: streaming Whisper-class model on the GPU (faster-whisper large-v3 or a turbo
  variant) via the `abacus-gpu` inference command, or a hosted streaming STT. Partial
  transcripts go back to the client for live captions.

## LLM
- System prompt: Aura's persona (warm, curious, playful, speaks in short spoken-style
  sentences, never breaks character for world questions, is honest that she is an AI if
  asked), the current needs state, the world state (nearby objects and their IDs), and the
  memory summary.
- Tools (structured commands):
  | Tool | Args | Behaviour |
  |---|---|---|
  | `swim_to` | `target`: user \| object_id \| area | pathfind and swim |
  | `dance` | `style`: spin \| sway | dance clip, music sting |
  | `wave` / `beckon` | — | upper-body gesture layer |
  | `pick_up` | `object_id` | swim to it, pick it up, show it to the camera |
  | `explore` | `area?` | wander route with `explore_scan` |
  | `rest` | — | swim to the clam bed, rest loop, energy regenerates |
  | `eat` | `food_id` | eat clip, hunger goes down |
  | `express` | `emotion`, `intensity` | facial blendshape target |
  | `remember` | `key`, `value` | write a memory fact (name, preference) |
- Needs affect behaviour: when energy is very low she may politely decline to dance and ask
  to rest instead. The LLM gets the needs as numbers plus a description.

## Text-to-speech
- An expressive neural TTS on the GPU (an open model listed in AGENTS.md) or a hosted
  voice. One consistent voice for Aura.
- The response is streamed sentence by sentence. The emotion tag from `express` is used as
  a style or prosody hint where the model supports it.
- Lip-sync: use phoneme or character timestamps from TTS when available; otherwise run
  forced alignment on the GPU (e.g. Montreal Forced Aligner or a wav2vec2 aligner). Map
  phonemes → 15 visemes → morph targets with coarticulation smoothing (40–60 ms blend).
  A fallback uses the audio amplitude to drive the jaw only. Lip-sync QA treats that
  fallback as a defect.

## Interruptions (barge-in)
- While Aura speaks, voice activity detection keeps running against the echo-cancelled mic
  input. If the user talks for more than 250 ms, Aura's audio fades out over 120 ms, her
  mouth relaxes, she plays a short "listening" head tilt, the client sends `cancel`, and the
  server aborts the LLM and TTS.
- The interrupted reply is cut to what was actually played before it goes into the
  conversation history, so the LLM knows what she really said.

## UI states
`idle` → `listening` (ring pulses with the input level) → `thinking` (soft shimmer) →
`speaking` (subtitles) → back to `idle`. Push-to-talk (spacebar or a held button) and
hands-free mode. The text box is always available.
