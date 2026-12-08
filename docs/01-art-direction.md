# 01 — Art direction

## Target
Fantasy realism with a AAA real-time look. Reference point: a modern cinematic game
character seen close up. Aura should read as a believable living being, not a toy.

**Do:** subsurface-scattered skin with pores and fine vellus detail; wet, glossy eyes with
a corneal bulge, a visible limbal ring and caustic light catching in them; hair in strand
clumps that drift slowly in the current; iridescent scales whose hue shifts with view angle
(thin-film interference); natural human proportions above the waist (7.5 heads); the
skin-to-scale transition at the hips is gradual, not a seam.

**Don't:** cartoon or anime proportions, oversized eyes, low-poly faceting, flat or plastic
shading, an uncanny frozen face, rainbow saturation everywhere.

## Character sheet — Aura
- Age read: early-to-mid twenties. Warm, curious, slightly mischievous.
- Skin: light olive with a cool undertone, faint bioluminescent freckles across the shoulders
  that glow when she is happy.
- Eyes: deep sea-green with gold flecks. Large *real-human* size, not stylised.
- Hair: long, waist length, dark copper fading to teal at the tips. Braided strands with
  small pearls.
- Tail: teal → indigo gradient, scales about 1.5 cm at the hip growing to 4 cm mid-tail. The
  fluke is translucent like a fin, with visible rays, and edged in pale gold.
- Accessories: woven kelp-and-shell top, a pearl circlet, a small conch on a cord (used in
  gestures).
- Silhouette rule: readable at 64 px tall (the camera's far-orbit distance).

## Palette and lighting
- Water: deep blue-teal (#0B3A4A → #062330) with a sunlit zone near the surface (#4FB3BF).
- Accents: coral warm pinks and oranges (#E8735A, #F2A65A). Bioluminescence cyan (#7FF5E8).
- Key light: sun from above, broken by surface caustics. Fill: blue ambient scatter.
  Rim: bioluminescent accents.
- Atmosphere: depth fog with an exponential falloff, visible god rays (volumetric
  sunlight), suspended particles (marine snow), bubbles.

## The 10 concept-image briefs
Generate each at 2048 px or larger. Keep the character sheet above in every prompt so
Aura stays the same across images. Lock one seed per subject after picking the best of 4–8
candidates.

1. **Portrait.** Close-up three-quarter view, soft overhead caustics, hair drifting, gentle
   smile, eyes catching the light. Shallow depth of field. Purpose: face sculpt and shader
   target.
2. **Full-body anatomy turnaround.** Front, side and back in neutral A-pose on a plain
   blue-grey background, even lighting. Purpose: image-to-3D input and rig proportions.
3. **Underwater sanctuary.** Wide shot: coral gardens in the foreground, a pale nacre palace
   with arches in the midground, a treasure grotto and a resting chamber visible, fish
   schools, god rays.
4. **Application UI.** The scene with the overlay: a bottom dock (Talk, Feed, Play, Explore,
   Rest), top-left needs meters, a microphone listening ring, subtitles, a text-input
   fallback. Frosted-glass panels, readable over water.
5. **Voice interaction.** Aura facing the camera mid-sentence, mouth in a clear viseme, one
   hand gesturing. The UI's listening ring is active.
6. **Swimming.** Dynamic side view, the tail mid-stroke with the body undulating, a bubble
   trail, hair streaming behind.
7. **Feeding.** Aura catching a glowing sea-fruit dropped from above, delighted expression.
8. **Resting.** Curled on a giant clam bed in the resting chamber, eyes closed, soft
   bioluminescent glow.
9. **Expression sheet.** A 3×2 grid: joy, curiosity, sadness, surprise, sleepy, trusting
   warmth. Same lighting in every cell. Purpose: blendshape targets.
10. **Cinematic hero shot.** Low angle, Aura rising toward the sunlit surface, rays and
    particles around her, the palace silhouette below. Purpose: key art and trailer finale.

## How the concepts are used
- Images 1, 2 and 9 are modelling inputs (sculpt, image-to-3D, blendshapes).
- Images 3, 6, 7, 8 and 10 are lighting and composition targets for in-engine comparison
  shots: the camera presets in `05-behavior-and-systems.md` match these framings.
- Image 4 is the UI spec.
- QA compares in-engine screenshots side by side with these images; see `06-qa-plan.md`.
