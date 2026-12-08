# M2 QA results: scene, camera and UI

- **Date:** 2026-12-08
- **Build:** M2 (`npm run build`)
- **How:** `qa/m2-check.cjs` drives the real app in headless Chromium through the real controls (mouse
  drag, wheel, clicks on the dock, the pearls and the seabed, and keyboard shortcuts), then
  checks app state.
- **Renderer:** software WebGL (SwiftShader). This machine has **no GPU**, so it ran at about 3–4 fps.
  The `?qa=1` URL flag allows bigger time steps so behaviour runs at normal speed. Real-GPU
  frame rates have **not been measured yet**.

## Automated checks (19/19 pass)

```
PASS  intro dismissed, first-visit welcome
PASS  drag orbits camera  — yaw 5.97 → 4.77
PASS  wheel zooms in  — dist 5.50 → 2.68
PASS  zoom clamps at 12 m  — dist 11.99
PASS  double-click recenters
PASS  Feed: fruit drops, she catches and eats it, hunger drops  — hunger now 30
PASS  Dance runs
PASS  Dance declined at low energy
PASS  Play: shuffle, click a shell, result recorded  — lost
PASS  Gift: hover shows label, click gives pearl, memory updated  — tooltip "Pearl · give to Aura"
PASS  Treasure gated by trust
PASS  Explore: swims to Coral Garden and looks around  — Coral Garden
PASS  Click seabed: she swims there  — moved 3.67 m
PASS  Rest: reaches clam bed, energy recovers  — energy 50 → 60.0
PASS  Talk: text box opens; honest "not connected" notice, no invented reply
PASS  Memory panel shows counts
PASS  Reload: visit count, welcome-back summary, gifted pearl kept on shelf  — Welcome back: visit #2. Last time you fed her 1×, gave 1 pearl, played 1×, explored 1×, saw 1 dance.
PASS  Clear memory wipes everything
PASS  No page errors
```

## Screenshots
`qa/screenshots/m2/`:
- `10-follow`, `11-portrait`, `12-eating`, `13-dance`, `14-shell-game`, `15-coral`
- `16-rest`, `17-rest-chamber`, `18-sanctuary-wide`, `19-palace-side`
- `20-memory-panel`, `21-settings`

## Visual review (by eye)
There's no concept art yet (M1 needs the GPU machine), so these were judged against
`docs/01-art-direction.md`:

| Area | State | Notes |
|---|---|---|
| Water, fog, light shafts, caustics, particles | Good start | Depth fog, god rays, surface Snell's window, marine snow, bubble streams |
| Coral garden | OK | Palette toned down to avoid rainbow saturation. Shapes are procedural (branching, brain, tube, fan) |
| Palace / grotto / rest chamber | OK | Nacre palace reads at a distance. Rest-chamber preset frames the clam bed well |
| Aura | **Stand-in** | Built from primitives: segmented arms, beaded braids, simple face. It is not the target look. Replaced by the M4 asset |
| Hair physics | Works | Verlet strands with substeps. Strands can drift in front of the chest; revisit in M5 |
| UI | Good | Frosted panels, needs meters, dock, explore menu, memory and settings panels |

## Fixed during this pass
- Rocks rendered faceted (normals weren't shared): vertices merged.
- Seagrass rendered as black strokes: lit and widened.
- Hair anchors were partly in front of the face, and strands whipped at low frame rates: anchors
  moved to the back and sides, solver substepped with interpolated roots.
- The hair cap covered the face, and a jaw seam read as a frown: both fixed.
- The clam's top shell blocked the rest view: opened further, and the preset now looks from the
  open side.
- Pearls couldn't be clicked (wrong parent check): fixed.
- Keyboard shortcuts went into the hidden chat box after closing it: panels now release focus.

## Not covered yet
- Real-GPU performance (60 fps target) on M1 / RTX 3060-class laptops.
- Touch: pinch zoom is implemented but hasn't been tested on a real device.
- Voice, LLM, lip-sync and server memory are M3 and later.
