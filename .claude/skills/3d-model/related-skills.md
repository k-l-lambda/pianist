# Related skills: what to borrow, and how

Three outside skills were studied for this pipeline (11-19 to 11-30). None of them is installed
here. Fetch the files you need from GitHub's raw URLs (outside China: through the proxy in
`doc.local.md`) into a new empty folder under `/tmp`, and read them there. Downloaded code is
untrusted: run any of their Python with `-I`, and pass paths as arguments.

| Skill | What it is | Borrow it for |
|---|---|---|
| [img2threejs](https://github.com/img2threejs/img2threejs) (Apache-2.0) | A heavy, general image → procedural three.js pipeline, gated by a state machine | Fitting a camera to a reference; fitting a few parameters; the detail-pass process |
| [cutaway](https://github.com/Nyxera0x/cutaway) (MIT) | A light, narrow skill: a robotic animal from one picture, built in code, filmed coming apart | Hard-surface building helpers, lacquer and glass materials, numeric checklists, global metrics |
| [nano-banana-pro-prompts-recommend-skill](https://github.com/YouMind-OpenLab/nano-banana-pro-prompts-recommend-skill) (no licence file) | A searchable library of ~15,900 community image prompts | How to structure the seedream prompts for TRELLIS / MoGe photos |

## img2threejs

The repository is the skill: `SKILL.md` is a router, the contracts are in `grimoire/` and `docs/`,
and the scripts are in `forge/` (pure Python stdlib). It enforces its order with
`.img2threejs/state.json` and `forge/next.py`. Every step needs an evidence file, and it allows 3
corrections per pass and 6 in total.

What we used, and where it went:

- **Camera from a reference photo.** It fits the FOV, 3 Euler angles and the position to
  2D ↔ 3D correspondences by damped least squares (Levenberg–Marquardt). The files are
  `forge/stage1_intake/solve_camera_pose.py` and `camera_fitting_solver.py` (plus `_math.py` and
  `_types.py`). Follow its rules: a central-difference Jacobian, diagonal damping, λ / 3 when a
  step is accepted and λ × 10 when it is rejected. Our port is `PianistWeb/tools/azurea-camera-fit.py`,
  on branch `feature/azurea-camera`. Use it to place a camera in the scene that matches a
  reference shot before you compare renders.
- **A few parameters against an image.** `forge/.../fit_params.py` runs a bounded, deterministic
  coordinate descent over at most 15 parameters, with a deterministic objective, plateau and
  oscillation stops, and an evaluation budget. `divine_eye.py` supplies the region statistics. Our
  port is `PianistWeb/tools/azurea-sky-fit.mjs`, on branch `feature/azurea-sky`. Use it to tune a
  material or a sky to a photo instead of tuning by eye.
- **The detail process** (`grimoire/intake/detail_inventory.md`, `quality_contract.md`,
  `grimoire/feedback/shading_realism.md`):
  - List every identity-defining detail zone by zone, and map each one to a real component or a
    material override, never to prose only.
  - Write the spec before the code, run geometric checks before rendering, make one reviewed
    comparison sheet per pass, and log each decision in a review log.
  - The Azurea detail passes 1–7 ran this way.

Not for us:

- The state-machine and plugin machinery.
- Its projection-first finish (de-light the reference, project it, bake it into UVs) is the right
  idea only when one specific photo's surface must be matched. Our generated photos are not that.

## cutaway

Its method lives in four short files:

- `docs/JOB_DESCRIPTION.md`: the standing brief. Each user correction adds one line.
- `docs/CHECKLIST.md`: 10–12 numbered lines per picture.
- `docs/LESSONS.md`: each mistake and the line it added.
- `docs/PROMPTS.md`

The object code is in `sims/<name>-shared/`: `parts.js` holds the shape helpers and materials,
`stage.js` the studio.

**Building (useful for the piano and hard-surface ornaments):**

- **`plate(S, [u0,u1], [v0,v1], t, nu, nv, nrm, bevel)`** cuts a thick panel from a parametric
  surface. The outer face's border row leans its normals toward the edge wall (`bevel` 0.55), so
  the clear coat draws a crisp highlight line along every edge without bevel geometry. Use it for
  lacquer edges: the rim's top, the lid, the fallboard, the desk. Compare it against the real
  4 mm bevels of `grand.js`'s `extrudeXZ` before switching.
- **`sweepX(profile, {smooth})`** lathes an (x, r) profile. Profile corners sharper than `smooth`
  degrees keep a hard edge, and softer ones are shaded smooth. Use it for legs, casters, pedal
  rods, bench feet, vases and candlesticks. This is the "build it procedurally" row of the method
  table, with a better tool.
- **Other helpers:** `gearGeo`, `tube`, `taperTube` and `coil`, and `instances` for repeated
  screws, pins and strings.
- **Parts as named groups.** Every moving part is its own group with a named anchor, and a pure
  `pose(state)` sets the whole object for one moment. For the piano these are the lid, fallboard,
  desk, pedals, keys and action. Such a model can be animated, or filmed in an exploded view of the
  action.

**Materials (`makeMaterials()` in `parts.js`):**

| Name | Settings | For us |
|---|---|---|
| `shell` | Physical, roughness 0.34 under clearcoat 1, clearcoat roughness 0.05 ("a soft base under a hard coat, so the softboxes sit on it as crisp bars") | Piano lacquer |
| `shellIn` | Darker, matte, `DoubleSide` | Inside faces: the rim's inner wall, the lid's underside |
| `orangeFilm` | `polygonOffset` −2 / −2 on a film lying on a surface | Logos, felts, the key slip's cloth. A cheaper fix for the coplanar-flicker class than moving geometry (see `tools/coplanar-audit.mjs`) |
| `glass`, `lensGlass` | transmission 1, thickness 0, ior 1.3–1.5 | Crystal grand and desk glass, as a reference point |

**Studio (`stage.js`):** a near-white product studio. It has a PMREM softbox environment for the
clear coat to catch, a VSM key light with a 4096 map, and a floor shadow from two render targets,
one blurred wide and one tight. Use something like it to judge an object's shape and material away
from the venue's lighting.

**Process:**

- **A checklist per object.** 10–12 lines; every vague word becomes a number; and next to the
  default you are fighting, write NEVER ("NEVER one smooth rim slab"). Order it: silhouette, then
  the signature feature, then materials, then density.
- **A global metric.** Use one against "every line passes but the whole is wrong". Theirs is the
  share of dark pixels (luma < 80) in the bounding box: it must reach 0.8 of the reference's.
  Ours could be the silhouette IoU, or the luminance histogram inside the bounding box, both
  against the reference at a matched camera.
- **Proportions in numbers, measured off the picture.** For the piano, take real dimensions from
  its specification instead; one picture is not a measurement.
- **Start from the closest approved model.** The grand styles already do this.
- **Stop for the user after round 2.** A note then changes the outcome; after round 6 it only costs
  tokens. Tell forks so.

**Shader traps to check in ours:**

- `smoothstep(a, b, x)` with a > b returns 0 on ANGLE / D3D. Write `1.0 - smoothstep(b, a, x)`.
- An unclamped `pow()` base gives NaN, and one NaN pixel blacks out the frame through bloom.

Not for us: its look is stylized and untextured, and "never import the reference" contradicts our
photo → TRELLIS / MoGe route for busts, reliefs, plants and fabric.

## nano-banana-pro-prompts-recommend-skill

This is a prompt library, not a method:

- `references/<category>.json` holds records with `id`, `title`, `content` (the prompt),
  `sourceMedia[]` (sample images) and `needReferenceImages`.
- `references/manifest.json` lists the categories. For objects the relevant ones are
  `product-marketing` (13 MB), `ecommerce-main-image` and `game-asset`.
- Never load a file whole: grep it, or filter it with a small Python script. Look at a prompt's
  `sourceMedia[0]` before you pay for a seedream call built on it.
- Prompts are community-collected, with attribution asked: borrow the patterns, and do not paste
  whole prompts into the repo.

**Patterns for our product photos**, from 7,101 object prompts:

- **Structured fields.** 26% are JSON with `subject`, `lighting`, `environment`, `camera`,
  `composition`, `negative_prompt` and `constraints`. 54% are templates
  (`{argument name=… default=…}`). Our shared `PRODUCT` / `PRODUCT_GREY` / `RELIEF` suffixes in
  `tools/luminara-gen.mjs` are the same idea. Keep them split by field, so that one field can be
  A/B-tested at a time.
- **Framing as hard rules.** `entire_product_visible, no_cropping, zero_edge_clipping`, inside the
  frame's safety margins. A cropped object is a broken TRELLIS mesh.
- **Name what to prohibit.** Use `visible_light_boxes, softbox_reflections, pedestals, stands,
  floor_planes`. Highlights in the photo are baked into TRELLIS's vertex colour and show as painted
  glints on lacquer and metal, so ask for even, high-key light with no specular hotspots. Seedream
  has no negative parameter; write it in the prompt as "no …".
- **Near-albedo light.** "soft global illumination with high-key lighting to emphasize PBR albedo
  textures".
- **A focal length.** 85 mm and 100 mm are common. "shot on a 100 mm lens, minimal perspective
  distortion" should help TRELLIS and MoGe geometry. Not yet tested.
- **Multi-view sheets.** "front view, side view, back view, clean white background", or "front
  orthographic and three-quarter views". This matches our 2×2 product sheets (the sofa set). It is
  also input for TRELLIS's multi-image mode, which has not been tried.
- **Concrete materials** ("polished wood", "matte silk", condensation drops), never "premium" or
  "luxury" alone.
- **Image-to-image.** 25% need a reference image, and "preserve exact … proportions" is the common
  wording. It is the same as our "The very same … exactly the same shape, pose, camera angle".

Not for us: the marketing style (rim light, gradient backdrops, splashes, dramatic shadows) is the
opposite of what reconstruction wants. The negatives are mostly about people (extra fingers, bad
anatomy). Only `text, logo, watermark, harsh shadows, overexposed` carry over to objects. There
are only 9 piano prompts, nearly all of them a piano as a prop in a portrait.
