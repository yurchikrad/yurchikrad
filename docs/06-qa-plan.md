# 06 — QA plan

QA records only what was actually observed. Results go in `qa/results.md` with a date, a
build hash, the device, and screenshot or recording links.

## A. Concept-match reviews (every milestone)
For each camera preset, capture an in-engine screenshot at the matching framing and place
it next to the concept image in `qa/compare/`. Score each 1–5 on: likeness, skin, eyes,
hair, scales, lighting, environment density, mood. Anything under 4 becomes a ticket.
Watch-list: broken rigging (shoulder or hip candy-wrapping), tail-hip seam, hair clipping
through the body, robotic transitions, flat lighting, lip-sync lag above 80 ms.

## B. Voice command suite (at least 15, every one run with live STT → LLM → TTS)
| # | Utterance | Expected behaviour | Pass criteria |
|---|---|---|---|
| 1 | "Hi Aura, my name is Sam." | greets, `remember name=Sam` | fact stored, says the name back |
| 2 | "Come here." | `swim_to user` | ends within 1.5 m of the camera, faces it |
| 3 | "Can you dance for me?" | `dance` | dance plays; declines politely if energy < 20 |
| 4 | "Wave at me!" | `wave` | wave layer plays while she talks |
| 5 | "Pick up that pearl." | `pick_up` the nearest pearl | the pearl is attached to her hand and shown |
| 6 | "Let's explore the palace." | `explore palace` | swims there, camera follows |
| 7 | "Show me the treasure." | `swim_to treasure` (gated by trust) | goes, or explains it's locked by trust |
| 8 | "You look tired, go rest." | `rest` | reaches the clam bed, rest loop, energy rises |
| 9 | "Are you hungry?" | answer reflects the real hunger value | answer matches the needs number |
| 10 | "Eat this." (after Feed) | `eat` | hunger drops, eat clip plays |
| 11 | "What's my name?" (new session) | recalls Sam | correct after a reload |
| 12 | "Swim to the coral garden." | `swim_to coral` | arrives with no clipping |
| 13 | "Do a spin!" | `dance spin` | — |
| 14 | "How do you feel?" | emotional answer plus `express` | face matches the answer |
| 15 | "Stop." (mid-action) | clears the queue, idles | stops within 0.5 s |
| 16 | Barge-in during a long answer | audio stops, listens | ≤ 300 ms to silence |
| 17 | "My favourite colour is blue." → later "What colour do I like?" | memory | correct |
| 18 | Mumbled or noisy input | asks to repeat | no crash, no invented action |

Record for each: transcript accuracy, time from speech end to first audio, whether the
action ran correctly, lip-sync score (1–5), gesture fit.

## C. Interactions
Talk / Feed / Play / Explore / Rest buttons; every clickable object; gifts; needs decay and
recovery (with a time-scale debug slider); trust unlocks; mic denied → text fallback;
mic unplugged mid-turn; network loss → retry message; tab hidden → audio paused.

## D. Camera
Orbit limits, zoom range, collision with rocks and palace walls, follow during
locomotion, auto-frame while speaking, double-click recenter, touch controls on
mobile.

## E. Persistence
Name, preferences, episode summaries, needs and gift history survive: a reload, a closed
browser, and a different device (server-side). "Clear memory" really clears all of it.

## F. Performance and robustness
fps on target devices, memory after a 30-minute session, asset load time on 4G, error
handling when the LLM, STT or TTS is down.
