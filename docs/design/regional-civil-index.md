# Authored regional civil index v2

This bounded portable slice follows [ADR-0014](../adrs/adr-0014-authored-regional-civil-bake.md). It is not a full atlas-v2 generator or a live world.

## Profiles and terrain

All eleven culture IDs are represented exactly once: elf, dwarf, gnome, goblin, merfolk, valkyrie, orc, ogre, demon, skeleton and human. Each supplied profile has schema version 1, own SHA-256 digest, mutual foreign-frontier compatibility, relative unsigned integer weights (mountain, gentleness, climate, fertility, water, cave, trade and resource), minimum suitability, 0–10 settlement quota, 0–100 per-mille diaspora limit and authored style/kit/material/layout/orientation/defence references. These are host-authored priors, never a declaration of immutable cultural behaviour. IDs are opaque references; actual profiles, structures, laws and resources are not generated here.

The source is 1–4,096 unique 100 m macro cells. Each canonical cell contains an authored core marker or null, normalized affinity evidence (integer 0–1,000), water kind, settlement eligibility, and road access/network. The source hash is a host-pinned reference; the computed input hash pins the actual normalized cells and profiles. All eleven cores must be in the supplied region and each must be contiguous across cardinal neighbours. X wraps at 999/0; Z does not wrap. A foreign/neutral frontier is eligible only if adjacent to the own core and all neighbouring cultural markers, plus the cell's foreign core marker if any, are mutually compatible with the requesting culture. Missing cells never imply traversability.

## Settlement allocation

For a profile and a terrain cell, suitability is the floor of the sum of weight times normalized evidence divided by the sum of weights. A cell must be authored settlement-eligible and road-connected, and pass the profile's threshold. Within each locality, candidates are ranked by decreasing suitability then lexical cell ID. Cores are allocated for every culture before any foreign frontier, then diaspora is permitted up to floor(quota × maximumDiasporaPermille / 1000). Cultures are evaluated lexically, with globally unique cell occupation. The bake rejects unmet quotas instead of silently exceeding the diaspora cap or placing settlements on disallowed terrain. Final regional placement metrics are derived from emitted settlements, not input markers. The 10% cap implies at least 90% regional placement for a successful fully met set, exceeding the 85% floor.

## Connected road index

The host labels passable cells with road network IDs and explicit land, bridge or pontoon eligibility. Wet cells cannot use a land road; land cells cannot implicitly claim a crossing. Each network containing settlements uses a single cardinal breadth-first shortest-path tree from the lexically first settlement, using canonical neighbour order for ties. Each other settlement emits a route referencing shared, deduplicated segment records. No road is generated across absent/blocked cells or a different network; disconnected requested groups fail closed. Separate network groups can remain separate until authored links are added. Each segment has one owner tile from its lexically smaller endpoint plus cross-tile references in participating tile indexes. Route eligibility is planning evidence, not physical collision, bridge construction, cost optimisation, canal hydraulics or proof of terrain grading.

## Identity and limitations

The result emits canonical profile hashes, core regions, final settlement descriptors, routes, segments, tile indexes and placement metrics; input and content SHA-256 digests are order-invariant. V1 APIs and earlier v2 reducers remain untouched. This is one bounded deterministic slice: full terrain-generated regional cores, all production profile content, materials/civil/structure/ruin/defence layers, route grading and physical crossing models, multi-region partition stitching and true atlas-v2 materialization and publication remain open. No flags, authority, gold, stocks, world files or saves are changed.

Focused tests exercise all eleven profile IDs, disposable Dwarf/Merfolk/Human affinity choices, core and route seam ownership, pole rejection, mutual frontier compatibility, explicit diaspora cap and routes/metrics, negative impossible wet/disconnected routes, immutable hash replay and a bounded 4,096-cell double bake.
