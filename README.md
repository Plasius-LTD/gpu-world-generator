# @plasius/gpu-world-generator

[![npm version](https://img.shields.io/npm/v/@plasius/gpu-world-generator.svg)](https://www.npmjs.com/package/@plasius/gpu-world-generator)
[![Build Status](https://img.shields.io/github/actions/workflow/status/Plasius-LTD/gpu-world-generator/ci.yml?branch=main&label=build&style=flat)](https://github.com/Plasius-LTD/gpu-world-generator/actions/workflows/ci.yml)
[![coverage](https://img.shields.io/codecov/c/github/Plasius-LTD/gpu-world-generator)](https://codecov.io/gh/Plasius-LTD/gpu-world-generator)
[![License](https://img.shields.io/github/license/Plasius-LTD/gpu-world-generator)](./LICENSE)
[![Code of Conduct](https://img.shields.io/badge/code%20of%20conduct-yes-blue.svg)](./CODE_OF_CONDUCT.md)
[![Security Policy](https://img.shields.io/badge/security%20policy-yes-orange.svg)](./SECURITY.md)
[![Changelog](https://img.shields.io/badge/changelog-md-blue.svg)](./CHANGELOG.md)

GPU-assisted world generation focused on voxel-first terrain, biome synthesis,
and renderer-ready derived outputs. Voxel chunks are the authoritative world
state; heightfields, meshes, proxy outputs, and decorations are derived from
seeded chunks plus edit journals.

## Persistent Zoned Atlas

The versioned world-atlas API describes finite, persistent worlds independently
from their local voxel materialization. The shipped `origin-shard` contract is a
100 × 50 km atlas with east–west wrapping and logical polar boundaries:

- 5,000 immutable 1 km tiles;
- 500,000 aligned 100 m macro zones;
- 50,000,000 logical 10 m local zones, generated only when requested; and
- 32 m vertical slabs across the fixed −1,024 m to +2,560 m domain.

`createWorldAtlasBakePlan(...)` and `bakeWorldAtlas(...)` deterministically
derive the overview, climate, hydrology, geology, biome/flora profiles, and
content-addressed tile binaries. `decodeWorldTile(...)` validates an untrusted
tile, including nested model transforms, bounds, and LOD hints, and can verify
its SHA-256 content hash. Address helpers use half-open
bounds so each point has one owner; X wraps modulo 100,000 m and Z clamps to the
logical polar interval.

Macro hydrology persists drainage role and Strahler order alongside explicit
riverbed gravel, floodplain silt/clay, alluvial thickness, bedrock, soil,
sediment, water-surface height, water-table, and aquifer fields. Local
materialization therefore samples geological river support rather than
repainting a generic surface.

```js
import {
  bakeWorldAtlas,
  createWorldAtlasBakePlan,
  decodeWorldTile,
  getWorldEditDirtyAddresses,
} from "@plasius/gpu-world-generator";

const plan = createWorldAtlasBakePlan();
const result = await bakeWorldAtlas(plan, {
  tileKeys: [{ tx: 0, tz: 0 }],
  writeTile: async ({ binary, contentHash }) => {
    const verified = await decodeWorldTile(binary, { expectedContentHash: contentHash });
    console.log(verified.key);
  },
});

const dirty = getWorldEditDirtyAddresses({
  schemaVersion: 1,
  id: "paint-across-seam",
  worldId: "origin-shard",
  atlasRevision: plan.atlasRevision,
  operations: [{
    kind: "materialPaint",
    center: [99_999, 1, 15],
    radiusM: 6,
    materialId: 4,
  }],
});
```

`WorldSpatialModelInstanceV1` uses canonical model references from
`@plasius/asset-contracts`; consumers must not invent package-local model
identities. Atlas density edits also expose mass-closure validation so a shared
mutable edit log can preserve the accepted world/ledger conservation rule.
Dirty-address derivation includes the one-metre local sampling halo, including
wrapped seam neighbours, so cached meshes cannot retain stale boundary samples.

### Bounded civil stock and transport epoch

`advanceWorldCivilTransportEpochV2` advances exactly one host-authored world
day over a pinned regional settlement/road index. Explicit ordered production,
local demand, road transport and maintenance operations consume actual stock
and finite shared segment capacity. Road wear persists across days, can block
movement, and is recovered only by authored material-consuming repair; host
closures cannot be cleared by the reducer. Each result reports unmet demand,
exact closed integer stock/wear ledgers and deterministic immutable hashes.

```js
import { advanceWorldCivilTransportEpochV2 } from "@plasius/gpu-world-generator";

const next = await advanceWorldCivilTransportEpochV2({
  snapshot,
  expectedAtlasRevision: snapshot.atlasRevision,
  expectedRegionalContentHash: snapshot.regionalContentHash,
  expectedRevision: snapshot.revision,
  toWorldDay: snapshot.worldDay + 1,
  regional, // trusted pinned prior regional index
  operations, // trusted host-authored ordered daily schedule
});
```

See [civil transport epoch design](./docs/design/civil-transport-epoch.md)
for operation rules, shared road limitations and three-year replay evidence.
This reducer does not control NPCs, authorize stock, determine economic rates,
commit ledger entries, advance clocks or mutate a live world.

### Bounded physical cave materialization preview

`previewWorldCavePhysicalMaterializationV2` verifies a pinned sparse cave
graph and up to four trusted loaded cell-centred local voxel slabs. Explicit
chamber/passage dimensions and material/support palettes create real dry
air volume and retained solid supports. It rejects wet/unknown/protected or
unsupported conditions, missing neighbors, blocked connectivity and finite
budgets. Actual existing voxel-block collision meshes suppress internal faces
across loaded wrapped X and signed vertical slab boundaries.

```js
import { previewWorldCavePhysicalMaterializationV2 } from "@plasius/gpu-world-generator";

const preview = await previewWorldCavePhysicalMaterializationV2({
  ...authoredCavePlan,
  schemaVersion: 2,
  atlasRevision,
  index,
  expectedIndexHash, // trusted host pin
  sources, // pinned, loaded local occupancy/mask evidence
});
```

The result is disposable physical occupancy, collision and replay evidence,
not global cave materialization, surface access, load-bearing simulation or
authority to alter terrain. See [physical cave preview design](./docs/design/cave-physical-preview.md).

### Bounded city physical construction preview

`previewWorldCityConstructionV2` applies four actual disposable occupancy
stages to a pinned 10 m × 10 m × 32 m cell-centred voxel slab: earthworks,
foundation, explicit structure cells and connected road finish. It checks
dry terrain/cut/fill limits, approved editable masks and materials, contiguous
foundation support, face-connected structural anchors, entry/road headroom
and non-overlapping footprints. The final result includes the existing
voxel-block collision mesh and exact cell/volume evidence.

```js
import {
  hashWorldCityPreviewSourceV2,
  previewWorldCityConstructionV2,
} from "@plasius/gpu-world-generator";

// The host verifies and independently pins this source digest.
const sourceHash = await hashWorldCityPreviewSourceV2(source);
const preview = await previewWorldCityConstructionV2({
  ...authoredPlan,
  schemaVersion: 2,
  source,
  expectedSourceHash: sourceHash,
  expectedAtlasRevision: source.atlasRevision,
  expectedEditRevision: source.editRevision,
});
```

See the [city physical preview design](./docs/design/city-physical-preview.md).
This preview does not grant rights, price or reserve resources, simulate
structural loads/hydrology, mutate world state or perform cross-slab work.

### Exact physical stage settlement candidates

After an authenticated host has approved a work-order stage separately, use
`prepareWorldCityStageSettlementV2` with the original pinned preview input,
the current trusted slab, selected receipts and the approved stage decision.
It independently replays preceding stages, verifies the current edit
revision, occupancy/mask and selected receipt chain, and produces one exact
cell delta, material cell counts, resulting slab and native collider with
before/after hashes. `revalidateWorldCityStageSettlementV2` recomputes under
the current host evidence before the host's atomic application.

```js
const candidate = await prepareWorldCityStageSettlementV2({
  previewInput: immutableOriginalPlan,
  currentSource: authenticatedCurrentSlab,
  selectedReceipts: authenticatedSelectedChain,
  approval: authenticatedStageApproval,
});
const checked = await revalidateWorldCityStageSettlementV2(
  freshlyReadHostEvidence,
  candidate.receipt,
);
// The host alone may compare-and-select checked using its durable authority.
```

Same snapshot/approval gives the same receipt, not two commits. The next
stage requires the selected prior receipt and advanced revision. The latest
stage can be explicitly inverted using the separately approved
`prepareWorldCityStageRollbackV2` and `revalidateWorldCityStageRollbackV2`;
the physical revision advances rather than rewinds, and a new plan is needed
after compensation. No storage, player-input approval, ACL, reservation,
rate, financial/refund/salvage or world-application authority is provided.
See [exact stage design](./docs/design/city-stage-settlement.md).

### Verified bounded v2 layer composition

`composeWorldAtlasLayerManifestV2` independently replays bounded cave,
regional civil and natural results against trusted source pins, verifies
legacy v1 overview/tile-index bytes and checksum evidence, and produces a
content-addressed **partial** layer manifest with the fixed cumulative order.
Its explicit `bounded-layer-slice` qualification excludes publishing or claiming
a complete v2 atlas. All existing v1 contracts remain unchanged.

```js
import {
  composeWorldAtlasLayerManifestV2,
  selectWorldAtlasLayerDescriptorsV2,
} from "@plasius/gpu-world-generator";

const bundle = await composeWorldAtlasLayerManifestV2(verifiedSourceEvidence);
const selection = await selectWorldAtlasLayerDescriptorsV2({
  bundle,
  expectedManifestHash, // independently trusted immutable host pin
  expectedAtlasRevision,
  tile: { tx: 0, tz: 1 },
  slabY: -2,
  maxDescriptorCount: 512,
});
```

Selection emits exact tile/slab cave references, civil surface descriptors and
nonspatial natural references with ownership and a finite budget. It does not
materialize physical geometry or authorize a world action. See
[bounded composition design](./docs/design/bounded-layer-manifest.md).

### Authored v2 regional culture and settlement roads

`bakeWorldRegionalCivilIndexV2` accepts exactly eleven versioned, trusted
culture profiles and bounded authored 100 m terrain samples. It qualifies
contiguous wrapped cultural cores, weighted settlement suitability, mutually
compatible frontiers and a hard per-culture diaspora cap. Final settlement
descriptors retain approved profile references and have connected planned
road paths within explicitly authored network groups. The index distinguishes
wet crossing eligibility from land roads, deduplicates shared segments and
preserves single owner and cross-tile references. No actual culture values,
road structures, territorial authority or world stocks are generated.

```js
import { bakeWorldRegionalCivilIndexV2 } from "@plasius/gpu-world-generator";

const index = await bakeWorldRegionalCivilIndexV2({
  schemaVersion: 2,
  worldId: "origin-shard",
  atlasRevision,
  generatorVersion,
  terrainHash,
  profiles, // exactly eleven trusted WorldCultureProfileV1 records
  cells, // <= 4,096 trusted authored terrain cells
});
```

See the [regional civil index design](./docs/design/regional-civil-index.md)
for placement metrics, eligibility, route topology, deterministic replay and
remaining full atlas-v2 requirements.

### Bounded v2 subterranean graph

`bakeWorldSubterraneanIndexV2` creates an immutable, content-addressed sparse
cave graph from trusted geology samples, not from a player request. The
additive slice retains v1's world topology and ownership, including wrapped
X adjacency, half-open local zones and signed 32 m slab indices. It emits
stable node/edge/component identities, per-tile cross-boundary references,
entrance and support evidence, and potential groundwater paths and pooling
locations without creating water, chaos or deposit stocks.

```js
import { bakeWorldSubterraneanIndexV2 } from "@plasius/gpu-world-generator";

const index = await bakeWorldSubterraneanIndexV2({
  schemaVersion: 2,
  worldId: "origin-shard",
  atlasRevision,
  generatorVersion,
  geologySeed,
  geologyHash,
  minimumFormationPermille,
  minimumSupportPermille,
  cells, // <= 16,384 trusted authored geology samples
});
```

See the [subterranean graph design](./docs/design/subterranean-graph.md) for
classification, explicit source/ownership constraints and the bounded replay
qualification. This is not a full atlas-v2 bake or cave collision/mesh service.

### Bounded natural catchments and daily epochs

The standalone v2 natural-state slice exposes pure `solveWorldHydrologyChaosCatchment`
(immediate dirty catchment, existing daily discharge allowance) and
`advanceWorldNaturalEpoch` (exactly one subsequent day, trusted weather forcing).
Both receive a finite host-authored catchment snapshot with atlas, catchment and
revision fences. Water/snow and chaos use exact integer source/sink accounting;
explicit boundary exports preserve closure and directed drainage must be acyclic.
The reducers emit immutable state, pool depths, ordered transfers, opposite
90-day seasons and reproducible SHA-256 receipts. They read no clock or storage,
change no flags, and are not an authoritative server or full atlas-v2 bake.

```js
import {
  advanceWorldNaturalEpoch,
  solveWorldHydrologyChaosCatchment,
} from "@plasius/gpu-world-generator";

// snapshot and weather are trusted host-authored v2 data, not client input.
const dirty = await solveWorldHydrologyChaosCatchment({
  snapshot,
  expectedRevision: snapshot.revision,
  expectedAtlasRevision: snapshot.atlasRevision,
  expectedCatchmentId: snapshot.catchmentId,
});
const next = await advanceWorldNaturalEpoch({
  snapshot: dirty.snapshot,
  expectedRevision: dirty.snapshot.revision,
  expectedAtlasRevision: dirty.snapshot.atlasRevision,
  expectedCatchmentId: dirty.snapshot.catchmentId,
  toWorldDay: dirty.snapshot.worldDay + 1,
  weather,
});
```

See the [portable natural catchment design](./docs/design/natural-catchment-reducer.md)
for units, graph constraints, and deterministic three-year qualification. Weather
generation, material erosion/collapse, changing channel geometry and global
reconciliation remain future slices of #47; live world authority and feature
rollout stay in the host.

### Bounded settled local precipitation

`prepareWorldLocalPrecipitation` rederives an exact committed natural day
against independently trusted host input/output hashes and revision.
A host supplies a local metre footprint and bounded half-open world-second
intervals whose exact rain/snow litres sum to that node's settled
precipitation. `sampleWorldLocalPrecipitation` then checks the independently
expected current receipt and returns regional local phase and liquid-
equivalent intensity (mm per world hour), or explicit zero intensity
outside the footprint/interval. No climate generator, new authoritative
scheduler, clock, mutation, particle simulation or production weather
is introduced. See [local precipitation projection](./docs/design/local-precipitation-projection.md).

### Zoned Streaming and Residency

`planWorldView(...)` applies the fixed 0.5 m, 1 m, 5 m, 25 m, and 100 m
representation ladder with 20% transition hysteresis. Plans include coarse
fallbacks, stable work keys, obsolete-work cancellation, every required owner
tile, and one horizontal velocity-directed prefetch tile. The published low,
standard, and high budgets cap CPU/GPU residency at 128/192 MiB, 256/384 MiB,
and 512/768 MiB with two, four, and eight generation jobs respectively.

`materializeWorldLocalZone(...)` reconstructs only a 32 m slab that intersects
surface, fluid, or a local edit envelope. Its 0.5 m and 1 m outputs call the same
world-space density/material sampler, replay ordered edits, consume persisted
geology, and reconstruct stable flora instances from profile seeds plus
canonical model references. `assembleWorldZoneGeometry(...)` loads the sampling
halo and spatial-model owners, deduplicates stable model ids, and emits terrain,
fluid, and model clip planes against the destination zone. Each clipped model
retains its canonical asset identity while exposing a wrapped render transform
and bounds for destinations across the east-west seam.

```js
import {
  WORLD_RESIDENCY_BUDGETS,
  assembleWorldZoneGeometry,
  materializeWorldLocalZone,
  planWorldView,
} from "@plasius/gpu-world-generator";

const view = planWorldView({
  worldId: "origin-shard",
  atlasRevision: "origin-shard-2026-07-v1",
  editRevision: 12,
  viewpoint: { x: 99_995, y: 24, z: 25_000 },
  velocity: { x: 8, z: 0 },
  budget: WORLD_RESIDENCY_BUDGETS.standard,
});

const chunk = materializeWorldLocalZone({
  key: view.localChunks[0],
  tiles: decodedOwnerTiles,
  edits: orderedTileEdits,
});

const mesh = assembleWorldZoneGeometry({
  destination: view.localChunks[0].localZone.zone,
  tiles: decodedOwnerTiles,
  metresPerCell: 5,
});
```

`WorldResourceResidencyManager` accounts caller-owned CPU/GPU resources,
enforces concurrent-generation limits, respects pins and references, evicts in
the documented far-to-model order, and invokes every disposal callback at most
once. Admission rejects resources that cannot coexist with protected residents
before evicting any valid cache entry.

The package's hex zoning helpers remain supported as a legacy LOD and terrain
facility. Hex cells are not persistent world addresses and do not replace the
tile/zone/local-zone hierarchy above.

## Goals
- Voxel chunks for mining, destruction, caves, overhangs, sinkholes, lava
  deposits, and underground content.
- Full climate coverage across polar, cold temperate, temperate, arid,
  tropical, alpine, volcanic, freshwater, coastal, urban, and underground
  worlds.
- Renderer-ready XZ ground plane / +Y up outputs.
- Decorative and world-affecting instance generation for trees, shrubs, grass,
  water, snow, rocks, crystals, lava cracks, and related biome content.
- Shader-first pipeline with CPU fallback helpers and compatibility exports.

## Voxel World Authority

The preferred API is voxel-first:

```js
import {
  applyVoxelEditJournal,
  buildVoxelCollisionMesh,
  buildVoxelRenderSurfaces,
  buildVoxelSurfaceMesh,
  createVoxelFluidSimulationInputs,
  createVoxelEditJournal,
  generateWorldDecorations,
  getVoxelEditDirtyChunkKeys,
  materializeVoxelChunk,
} from "@plasius/gpu-world-generator";

const chunk = materializeVoxelChunk({
  key: { seed: 20260702, cx: 0, cy: 0, cz: 0 },
  climate: "temperate",
});

const journal = createVoxelEditJournal(chunk.key, [
  {
    id: "mine-entrance",
    kind: "subtractBrush",
    brush: { center: [12, 9, 14], radius: 3 },
  },
]);

const { chunk: editedChunk, delta } = applyVoxelEditJournal(chunk, journal);
const dirtyChunks = getVoxelEditDirtyChunkKeys(chunk.key, chunk.spec, journal.edits);
const mesh = buildVoxelSurfaceMesh(editedChunk, { journals: [journal] });
const collider = buildVoxelCollisionMesh(editedChunk);
const decorations = generateWorldDecorations(editedChunk);
const fluidInputs = createVoxelFluidSimulationInputs(editedChunk, { journals: [journal] });
const renderSurfaces = buildVoxelRenderSurfaces(editedChunk, { journals: [journal] });

console.log(
  mesh.materialIds,
  collider.exposedFaceCount,
  dirtyChunks.chunkKeys.length,
  decorations.instances.length,
  fluidInputs.sourceSinks.length,
  renderSurfaces.fluids.length,
  delta.dirtyMin
);
```

Chunks use signed density, where `density >= 0` is solid. Runtime deformation
is represented by ordered edit journals over deterministic base chunks.
Chunks own voxel cells; render meshing reads a shared lattice with a one-voxel
halo so adjacent chunks sample identical world-space boundary densities instead
of using skirts or filler geometry. `buildVoxelSurfaceMesh(...)` is the smooth
render surface; use `buildVoxelCollisionMesh(...)` for gameplay collision
because it emits shared, axis-aligned exterior faces from solid voxels so rigid
bodies cannot fall through visual spacing between individual samples. Runtime
tools should mark every chunk from `getVoxelEditDirtyChunkKeys(...)` for rebuild
after an edit, including halo-only neighbors.

## Fluid-Aware Rendering

Voxel materials still include water, lava, and sludge so biome rules, edit
journals, and resource layers can describe fluid placement. Rendering keeps
those fluids separate from solid terrain:

- `buildVoxelSurfaceMesh(...)` and `materializeVoxelMeshingField(...)` exclude
  liquid materials by default, so terrain triangles are never painted as water,
  lava, or sludge.
- `buildVoxelFluidBoundaryField(...)` emits solid non-liquid voxel boundaries
  for `@plasius/gpu-fluid`.
- `createVoxelFluidSimulationInputs(...)` emits fluid volume buffers,
  source/sink edits, boundary metadata, and dirty chunk keys for simulation.
- `buildVoxelRenderSurfaces(...)` returns separate `terrain`, `fluids`,
  `overlays`, and `decorations` payloads.
- `createVoxelMaterialPalette(...)` exposes terrain PBR-style material profiles
  and fluid material ids that map to `@plasius/gpu-fluid` water, lava, and
  sludge render materials.

This prevents the “blue mountain” failure mode: water and lava are simulation
surfaces/volumes derived from voxel state, not arbitrary solid terrain colors.

## Layered Fractal Model
Generation now uses three explicit fractal layers:
- Layer 1 (terrain trend): cumulative height banding where `0.0..0.2` is downward slope, `0.2..0.8` is flat, and `0.8..1.0` is upward slope.
- Layer 2 (features/obstacles): dedicated fractal mask for obstacles and prop placement (rocks, boulders, ruins, water ripples, etc).
- Layer 3 (foliage): dedicated fractal mask for vegetation density (trees, bushes, grass tufts, reeds).

`TerrainCell` outputs may include `surface`, `feature`, `obstacle`, `foliage`, and `slopeBand` in addition to `height`, `heat`, `moisture`, and `biome`.

## Install (local)
```
npm install
npm run build
```

## Usage (WGSL)
```js
import {
  assembleWorkerWgsl,
  loadJobWgsl,
} from "@plasius/gpu-worker";
import { terrainWgslUrl, loadTerrainWgsl } from "@plasius/gpu-world-generator";

const jobWgsl = await loadTerrainWgsl();
await loadJobWgsl({ wgsl: jobWgsl, label: "terrain" });
const workerWgsl = await loadWorkerWgsl();
const shaderCode = await assembleWorkerWgsl(workerWgsl, { debug: true });
```

## Hex grid radius

`generateHexGrid(radius, level)` counts rings around the centre. Pass a non-negative safe integer. Radii 0, 1 and 2 produce 1, 7 and 19 cells respectively. Budget for `1 + 3 * radius * (radius + 1)` cells before calling. A valid number can still exceed available memory.

`generateTemperateMixedForest` uses six rings (127 cells) when `radius` is omitted, undefined or null. Zero selects only the centre. Both generators throw `RangeError` for invalid ring counts, including fractions, negative values, non-finite numbers, unsafe integers and strings. Check inputs before upgrading if you relied on empty or partial grids.

## Usage (Temperate Mixed Forest)
```js
import { generateTemperateMixedForest } from "@plasius/gpu-world-generator";

const { levelSpec, cells, terrain } = generateTemperateMixedForest({
  seed: 1337,
  radius: 6,
});
```

## Usage (raw import with bundlers)
```js
import terrainWgsl from "@plasius/gpu-world-generator/terrain.wgsl?raw";
```

## Worker DAG Manifests

`@plasius/gpu-world-generator` now publishes worker-first generation manifests
so chunk and voxel work can be scheduled as a multi-root DAG instead of a flat
queue.

```js
import { getWorldGeneratorWorkerManifest } from "@plasius/gpu-world-generator";

const streaming = getWorldGeneratorWorkerManifest();
const bake = getWorldGeneratorWorkerManifest("bake");

console.log(streaming.jobs.map((job) => job.worker.jobType));
console.log(bake.jobs.find((job) => job.key === "assetSerialize"));
```

- `streaming` models runtime chunk generation and mesh materialization.
- `bake` extends the DAG with asset serialization for background/offline output.
- Jobs include queue class, priority, dependencies, adaptive budget ladders, and
  debug allocation tags for integration with `@plasius/gpu-performance` and
  `@plasius/gpu-debug`.
- DAG profiles expose `descriptionKey` and `descriptionDefault` alongside the
  existing `description` field. Register `worldGeneratorTranslations` with
  `@plasius/translations` when rendering those descriptions:

```js
import { createI18n } from "@plasius/translations";
import {
  getWorldGeneratorWorkerManifest,
  worldGeneratorTranslations,
} from "@plasius/gpu-world-generator";

const i18n = createI18n({
  language: "en-GB",
  fallback: "en-GB",
  translations: worldGeneratorTranslations,
});
const manifest = getWorldGeneratorWorkerManifest();

console.log(i18n.t(manifest.descriptionKey));
```

## Render Representation Plans

`@plasius/gpu-world-generator` now also publishes explicit chunk
representation-tier plans so renderer and worker packages can coordinate near,
mid, far, and horizon outputs without guessing from distance alone.

```js
import { createWorldGeneratorRepresentationPlan } from "@plasius/gpu-world-generator";

const plan = createWorldGeneratorRepresentationPlan({
  chunkId: "hex-12-9",
  profile: "streaming",
  gameplayImportance: "critical",
});

console.log(plan.bands);
console.log(plan.representations.find((entry) => entry.output === "rtProxy"));
```

Each plan exposes raster-facing and RT-facing outputs separately, plus refresh
cadence, shadow relevance, chunk-identity preservation, and scheduling metadata
that downstream renderer and worker packages can prioritize by band and
importance.

## Wavefront Scene Source Adapters

`@plasius/gpu-world-generator` also publishes a renderer-facing adapter helper
so terrain and proxy meshes can move into the wavefront path without site-local
contract glue.

```js
import {
  createWorldGeneratorRepresentationPlan,
  createWorldGeneratorWavefrontSceneSourceAdapter,
} from "@plasius/gpu-world-generator";

const plan = createWorldGeneratorRepresentationPlan({
  chunkId: "hex-12-9",
  profile: "streaming",
});
const representation = plan.representations.find(
  (entry) => entry.output === "liveGeometry"
);

const adapter = createWorldGeneratorWavefrontSceneSourceAdapter({
  representation,
  mesh: {
    materialIds: ["terrain.grass", "terrain.rock"],
    positions: [-1, 0, -1, 1, 0, -1, 1, 0, 1],
    indices: [0, 1, 2],
  },
});

console.log(adapter.mesh.representationOutput);
console.log(adapter.mesh.refreshCadence);
```

The adapter preserves representation band, source chunk ids, source job keys,
material ids, RT participation, shadow relevance, and cadence so downstream
renderer packages can map live terrain, RT proxies, merged proxies, and horizon
shells to stable scene-source records.

## Demo
The voxel world demo lives in `demo/`. It renders package-generated climates,
world materials, decorative layers, and deformation tools. Run it with:

```
cd demo
npm install
npm run dev
```

## Development Checks

```sh
npm run lint
npm run typecheck
npm run test:coverage
npm run build
npm run pack:check
```

## Notes
- For Vite/Pnpm setups, raw WGSL import is the most reliable.
- See `docs/plan.md` for hierarchy and biome rules.
- See `docs/design/worker-manifest-integration.md` for the chunk/voxel DAG
  contract.

<!-- BEGIN PLASIUS RELEASE INTEGRITY -->
## Release integrity

CI keeps the administrative contributor registry outside Git and npm package
artifacts using exact, case-normalised path checks. CI runs on approved
GitHub-hosted runners for same-repository pull requests and `main`, with
package-manager cache finalization disabled; fork PR code is denied.
Publication uses the GitHub-hosted `production` job with Node 24 and a pinned
npm 11.6.2 client. It is token-free and proceeds only while the prepared SHA
is the exact `main` head after successful push-triggered CI. Do not dispatch CD
until the npm trusted-publisher binding is verified.
<!-- END PLASIUS RELEASE INTEGRITY -->

## Automatic npm releases

Run `.github/workflows/cd.yml` on `main` with `phase=prepare` and the intended
version bump. The schema-template pipeline prepares release metadata through a
pull request, waits for CI on that exact main commit, then publishes the sealed
package through npm trusted publishing in the `production` environment.
Normal privacy, audit, tests, coverage and artifact checks run automatically.
No separate release-owner or dependency-coordination admission is required.

`npm run privacy:check` checks repository path metadata. `npm run test:privacy`
tests the policy and release contract. `npm run pack:check` checks the package
against the reviewed inventory in `scripts/package-artifacts.json`; update that
inventory deliberately when public package files change. Add real notes under
`Unreleased`; only the release pipeline promotes them to a versioned section.

## Tokenless publication

Releases use this repository’s main `cd.yml` workflow and protected production environment with npm Trusted Publishing. The publishing job pins the reviewed npm client, rechecks current main immediately before publication, and isolates empty npm configuration. See the [release guard design](docs/design/tokenless-release-guards.md).
