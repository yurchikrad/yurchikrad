# 03 — GPU asset pipeline

> Every `abacus-gpu` step below is a **placeholder**. Copy the real subcommands and flags
> from `~/AGENTS.md` on the GPU machine. They weren't available when this was written, and
> none have been invented here.

## Step 1 — Concept images (GPU)
- `abacus-gpu <image-generation command per AGENTS.md>` with the briefs from
  `01-art-direction.md`.
- Output goes to `references/NN-slug.png` plus a `.json` sidecar (prompt, seed, model,
  command, GPU seconds).
- Gate: art-direction review. Is Aura the same character in every image? Do the images meet
  the do/don't list?

## Step 2 — Base mesh (GPU image-to-3D, then Blender)
1. Image-to-3D from `02-full-body.png` (front/side/back views) using the multi-view model
   that AGENTS.md lists. Generate the head separately at higher resolution from
   `01-portrait.png`.
2. Blender: import, merge the head onto the body, and **retopologise** (Quad Remesher, or
   manual work on the face). Targets: body 35–45k triangles, head 12–18k, with edge loops
   around the eyes, mouth and fingers for deformation. LOD1 at 50%, LOD2 at 20%.
3. UV unwrap: separate UDIM-style sets for head, body, tail and hair cards, then packed into
   3 atlases for the web.
4. Hair: 120–200 hair cards, 6–10 guide strands per clump for physics.

## Step 3 — Textures
- Bake from the high-poly generated mesh onto the low-poly mesh: normal, AO, curvature.
- Skin: albedo, roughness, a subsurface map and 4k micro-normal detail (tiled).
- Scales: a procedural hex-scale normal map plus a thin-film iridescence parameter map.
- GPU texture upscaling and detail passes if AGENTS.md provides them.
- Export: KTX2 (Basis UASTC for normals, ETC1S for colour) for the web.

## Step 4 — Rig (Blender)
- Spine with 6 vertebrae and 14 tail joints driven by a spline IK chain, plus fluke bones.
- Rigify-based arms and hands (full finger bones, for picking up pearls and waving).
- Face: 52 ARKit-compatible blendshapes plus 15 viseme shapes (Oculus/OVR set: sil, PP,
  FF, TH, DD, kk, CH, SS, nn, RR, aa, E, ih, oh, ou).
- Eye bones with a look-at target. Separate eyelid shapes for blinking.
- Weight painting checks: shoulder twist, wrist, hip-to-tail transition, jaw open with no
  tearing.

## Step 5 — Animations (Blender, with optional GPU motion generation)
Clips (30 fps, in-place with root motion extracted):
`idle_float`, `idle_look_around`, `swim_slow`, `swim_fast`, `turn_L/R`, `swim_up/down`,
`dance_spin`, `dance_sway`, `wave`, `beckon`, `pick_up`, `hold_show`, `eat`, `yawn`,
`rest_enter`, `rest_loop`, `rest_exit`, `laugh`, `surprised`, `sad_idle`, `explore_scan`.
- The tail propulsion stroke is driven procedurally at runtime (a sine wave travelling down
  the spline, with amplitude scaled by speed), layered on top of the clips.
- If AGENTS.md lists a text-to-motion model, use it for first drafts. A human then cleans up
  the contacts and timing in Blender.

## Step 6 — Environment
- Seabed terrain, coral kit (20–30 pieces), palace modular kit (arches, columns, domes in
  nacre material), treasure props (chests, pearls, coins, conch), a clam bed and kelp.
- Use a GPU image-to-3D model for hero props; build the modular pieces in Blender.
- Lightmaps and AO baked in Blender (Cycles on the GPU) for static geometry.

## Step 7 — Export
- glTF 2.0 (`.glb`) with Draco or meshopt compression and KTX2 textures.
- Budgets: Aura ≤ 15 MB, environment ≤ 40 MB, first meaningful frame ≤ 8 MB (stream the
  rest progressively).
- Log every GPU job (command, model, runtime, GPU type, seconds) to `gpu-log.jsonl`. The
  GPU workload summary is built from this log only.
