# reflect-env: what codevember-2026/18 suggested, and what this branch does

Studied: https://github.com/mrdoob/codevember-2026/tree/main/18 (WebGPU + TSL, three dev `7260d88`). Our scenes are
WebGL r186 with `onBeforeCompile`, so its code cannot be imported: the algorithms were rewritten in GLSL. Full study
notes: `Footages.local/render/codevember18-study/report.md` (untracked, outside the repo).

## Steps

| Step | Commit | Change |
|---|---|---|
| 1 | `ae4c1b4` | Polished curved ornaments read the environment blurred: the lamp's gold dome at least rough 0.3, the crystal ball 0.2 / coat 0.22 (`envBlur` in `src/luminara-ornaments/common.js`). The ceiling's thin rings of light came out as sharp contour lines; the lights' own glints stay sharp. |
| 2 | `a317c18` | Parallax-corrected environment reflections (`src/parallax.js`): the reflected ray runs from the shaded point to the room's shell and the probe is read towards that hit from its own centre (after the demo's box-projected probe; Lagarde & Zanuttini 2012). Luminara: a cylinder r 7 m, floor to 5 m. Azurea: a box. Off in the path tracer. |
| 3 | reverted | The floor mirror's GGX anisotropic spiral blur (`blurredReflection`). Two GLSL failures were found and fixed (a backtick inside an injected comment; `projectionMatrix[1][1]` rejected by ANGLE, replaced by a uniform), but the third attempt still smeared the window's sky across the floor: the radius/level scaling is not yet right. Reverted rather than shipped; the diagnosis is in the parent report. |

## Before / after

Each sheet: left the main branch, right this branch, same camera, same preset, piano hidden.

### Luminara, the fitted shelving camera

![Luminara shelving](before-after-luminara-shelving.jpg)

### Luminara, the room and low over the floor

![Luminara room and floor](before-after-luminara-room.jpg)

### Luminara, glossy ornaments

![Luminara ornaments](before-after-luminara-ornaments.jpg)

### Azurea

![Azurea](before-after-azurea.jpg)

## Costs (headless Chrome, 1280x800, 1x pixel ratio, median of 60 frames)

| Scene | Before | After |
|---|---|---|
| Luminara, room | 20.6 ms | 21.3 ms |
| Luminara, shelving camera | 16.7 ms | 16.7 ms |
| Azurea, default | 16.6 ms | 16.4 ms |
| Azurea, low over the floor | 16.7 ms | 16.7 ms |

(All at the ~60 Hz cap of the measurement; the camera-bound room view is the only one above it, by 0.7 ms. The
injection adds one function per fragment on standard materials, no extra passes.)

## Open problems

- Step 3 (the floor blur) is the most valuable idea of the three and is not done: the blur radius and mip level need
  to be derived once, from a proper GGX lobe fit, not tuned blind.
- The parallax correction is subtle in Luminara (the probe sits near the room's centre) and hidden behind the sea's
  own shimmer in Azurea; its A/B (parallax on/off) is `Footages.local/render/reflect-env-1202/s2/ab-check/`.
- Step 1 is a heuristic: 0.3 / 0.2 were picked by eye. A per-material "blurred env" pass (a PMREM level offset,
  as the demo does with `pmremTexture(..., rough)`) would be more principled.
- GTAO as contact shadow (step 4 of the study) was not attempted: it fights the lightmap bake.
