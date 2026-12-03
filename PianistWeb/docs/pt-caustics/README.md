# pt-caustics: dispersion, a frozen sample pattern, and a floor photon map

Studied first: the grand-crystal experiment's photon tracing and splatting (`photonTrace.ts`, `causticSplat.ts`,
`stableNoise.ts`). Notes in `Footages.local/render/grand-crystal-study/report.md` (untracked, outside the repo).
This branch ports three of its ideas into our own `three-gpu-pathtracer` 0.0.27 integration (WebGL, `onBeforeCompile`),
plus the Chinese-lantern idea that did not survive: dispersion, a seeded sample pattern, caustics.

## Steps

| Step | Commit | Change |
|---|---|---|
| 1 | `9454c13` | The path tracer's 64² blue-noise offset tile (three-gpu-pathtracer's `stratifiedOffsetTexture`) is rebuilt from a fixed seed (`seedBlueNoise` in `src/pathtracer.js`) instead of `Math.random`: the same noise on every page load, and an offline render no longer depends on how many draws came before the path tracer. `?ptnoise=frozen` (`--pt-noise frozen` in `tools/render-video.mjs`) holds the sample pattern still from frame to frame: a still shot's grain stops crawling (Azurea, crystal grand, 64 spp: frame-to-frame mean \|Δ\| 17.8 → 2.86, the rest the animated sea). Default unchanged. |
| 2 | `58c7dd8` | Dispersion in the path tracer (`patchDispersion`, `src/ptpatch.js`): a material's `dispersion` (three's physical-material property) splits the refracted direction per wavelength — four anchors, R/G/B weights by Cauchy's law — when a transmission ray refracts. three-gpu-pathtracer 0.0.27 has no dispersion of its own. |
| 3 | `c45f1c7` | The floor photon map (`src/ptcaustics.js`, `patchCaustics` in `src/ptpatch.js`, `src/azurea.js` names the target): the sun's photons are traced from the sun through the piano's transmissive parts (Snell, Schlick, Beer, TIR) and the ones that land on the floor bent more than 5° are splatted into an irradiance map the path tracer reads where a path meets the floor; the path tracer's own share of that light (a sun hit after a transmission, past a rough floor vertex) is dropped. The same commit caps a frame's exclusive render at 16 tiles (`src/ptsnapshot.js`): a whole sample's 64 tiles at 1280×720 (~3.5 s of GPU work queued in one frame) lost the context to the driver's switch-away timeout (`NVRM Xid 109`) every long run, the samples after it black. |

## What the caustics show, and where it falls short

The deflection histogram of the Azurea crystal grand in Golden hour (300 000 photons): 674 000 transmissions, and 865
photons recorded on the floor. Every photon that lands *without* bending is, by construction, left to the path tracer
(a flat sheet's shadow rays are attenuated, not blocked, so that light is already direct light): the piano's glass is
nearly parallel panels, which shift light rather than focus it, and its tint is dark, so little of it gets through.

The map over a 6 m square with a 25 mm blur is therefore a scatter of isolated dots rather than a caustic, and on the
floor it is close to invisible — the frames' mean is 2/255 darker (the dropped path-tracer share), and no pattern
reads. In Azurea the feature is, so far, honest but not worth its cost. It should pay off where the glass is clear and
strongly curved (Luminara's crystal ball, a cut-crystal body); that has not been rendered yet.

## Costs (headless Chrome, RTX 3090, 1280×720, 32 spp, `three-gpu-pathtracer`)

| | Scene build | Per sample |
|---|---|---|
| Main | 8.1 s | 2.94 s |
| This branch (caustics traced: 20 s of the build) | 28.3 s | 3.63 s |

The ~24 % per-sample cost is the map lookup in every floor hit plus the dropped direct-light term; the trace itself is
paid once per scene state (the map is cached by `causticKey`: the sun and the transmissive meshes' transforms).

With the tile cap the exclusive render is slower: 5.0 s/spp on the 3090 (a sample every four frames), 0.27–0.40 s/spp
on the render box's 4090s (one frame among five concurrent renders).

## Before / after

Each sheet: left the main branch, right this branch, the same camera, Azurea's Golden hour, crystal grand, 512 spp,
1280×720, denoised.

### The sun on the piano and the floor beneath it

![Azurea, caustics view](before-after-caustic.jpg)

### The case's edge, close (dispersion)

![Azurea, case edge](before-after-edge.jpg)

### The room

![Azurea, wide](before-after-wide.jpg)
