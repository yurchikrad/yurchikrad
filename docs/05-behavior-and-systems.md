# 05 — Behaviour, systems, camera and UI

## Animation state machine
States: `Idle`, `Swim`, `Dance`, `Gesture` (additive layer), `PickUp`, `Eat`, `Explore`,
`RestEnter` → `Rest` → `RestExit`, `Talk` (additive face/upper-body layer).
- Full-body transitions cross-fade over 0.25–0.5 s using inertialisation, with no snapping.
- Speaking is a **layer**, not a state: she can talk while swimming or eating (her mouth
  closes while she chews).
- Command queue: commands run in order. A new voice command can replace the queue
  ("stop", "come here").
- Locomotion: navmesh over the 3D swim volume (voxel A* on a coarse grid). The body banks
  into turns, and the tail stroke frequency follows speed.

## Living-face details
- Blinks every 2–6 s at random, lasting 120–180 ms, with occasional double blinks. She
  blinks during big gaze shifts.
- Eye saccades every 0.5–2 s while idle. She looks at the camera when you talk to her and
  at the target object when acting.
- Micro-expressions: a slow breathing cycle that moves the chest and nostrils, and
  expression intensity driven by the current emotion.
- Hair: Verlet strand physics with current turbulence (curl noise), plus collision with
  head and shoulder spheres.

## Needs simulation (`sim/needs.ts`)
Each value runs 0–100 and updates on a fixed tick. Real time also passes while the app is
closed (offline decay is capped).
| Need | Decays | Raised by | Effects |
|---|---|---|---|
| Hunger (100 = starving) | +1 every 90 s | Feed (−30), her own foraging (−5) | Above 70: mentions hunger, slower swimming |
| Energy | −1 every 60 s, ×2 while dancing or playing | Rest (+2 every 5 s) | Below 20: yawns, declines dancing |
| Happiness | drifts toward 50 | play, gifts, kind words | Expression baseline, glowing freckles |
| Trust | slow; only goes up | consistent visits, remembered facts, gifts | Unlocks behaviour: comes closer, shares secrets, shows the treasure room |

## Interactions
- **Talk**: opens the mic (or focuses the text box).
- **Feed**: drops sea-fruit from the surface. She swims to it and eats it (`eat`).
- **Play**: starts a mini-game. She hides a pearl and you click where it is; or she dances
  when happy enough.
- **Explore**: a guided swim to a named area (coral garden, palace, treasure grotto)
  while the camera follows.
- **Rest**: she goes to the clam bed; the session can end with her asleep.
- **Gifts**: click a pearl, shell or coin in the world to pick it up and give it to her.
  Trust and happiness go up, and the gift is remembered.
- Clickable objects are highlighted (rim light) on hover.

## Memory (`sim/memory.ts` + backend)
- Facts: `{key, value, source_turn, updated_at}`. Examples: name, favourite colour, things
  the user has told her.
- Episodes: a short LLM-written summary at the end of each session ("We explored the palace;
  you gave me a gold coin").
- Interactions log: feedings, gifts, play sessions with timestamps.
- On load: the facts, the last 5 episode summaries and needs are restored, and she greets
  you by name and refers back to the last visit. Memory can be viewed and cleared in
  Settings (privacy).

## Camera
- Third-person orbit around Aura: drag to orbit, scroll or pinch to zoom (1.2–12 m),
  damped. A collision raycast keeps the camera out of rocks.
- Automatic framing: when she speaks the camera eases toward a medium close-up; during
  locomotion it follows from behind with lag.
- Click the ground or an object to target it. Double-click Aura to recenter.
- Cinematic presets (for comparing with the concept art and for the trailer): `portrait`,
  `sanctuary_wide`, `swim_side`, `feeding_top`, `rest_chamber`, `hero_low`.

## Rendering checklist (match the concept art)
Physically based materials and ACES tone mapping; screen-space subsurface scattering for
skin (a pre-integrated fallback); an eye shader with refraction; thin-film iridescent
scales; projected caustics on all surfaces including Aura; half-resolution volumetric god
rays; depth-and-height fog; bloom on the bioluminescence; depth of field in cinematic mode;
a subtle chromatic underwater tint. Performance target: 60 fps on an M1/RTX 3060 laptop,
with a 30 fps "low" preset.
