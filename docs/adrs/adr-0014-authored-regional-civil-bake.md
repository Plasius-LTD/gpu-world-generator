# ADR-0014: Authored Regional Culture and Settlement Road Index

## Status

- Accepted — first portable regional/civil slice for #46, no rollout
- Date: 2027-01-02
- Version: 1.0

## Context

Atlas v2 must preserve v1 and add deterministic culture, settlement and route layers. Culture is regional rather than globally random; final placements must be qualified, not merely candidate seeds. No complete global v2 terrain or authoritative host exists in this package.

## Decision

- Export `WorldCultureProfileV1` and `bakeWorldRegionalCivilIndexV2` using all eleven canonical culture identifiers. Require exactly one versioned, independently content-hashed profile per culture: compatible foreign frontiers, weighted affinities, settlement quota, conservative diaspora limit, and host-approved material/style/kit/layout/orientation/defence references. Do not invent actual cultural profiles, resources, demographic values or defence stages.
- Accept bounded explicit 100 m terrain cells, pinned atlas/source hash, and authored normalized affinity evidence. Validate contiguous cores through cardinal connections including wrapped X, no pole wrap. Frontiers require adjacency to the own core and mutual compatibility with the foreign core and neighbouring cultures.
- Rank settlements by weighted integer affinity, stable address tie-break, and minimum threshold. Allocate all cultures' cores first, then compatible frontiers, then capped diaspora, with one settlement per cell. Reject unfulfilled authored quotas. Diaspora is at most 10% per culture, floored to whole placements; final core/frontier placement must be at least 85% overall.
- Connect settlements within each explicitly authored road network by deterministic cardinal shortest paths from the first sorted settlement. Reject disconnected groups. Wet road cells may only use explicit bridge/pontoon eligibility; land road cells use land eligibility. Paths identify shared deduplicated road segments, not free construction, waterways or traversable collision.
- Use stable address-based IDs, lexical segment owner, wrapped seam references in both tile indexes, sorted lists and SHA-256 input/content hashes. Freeze nested outputs. The snapshot is a portable planning index and does not authorize, allocate stock, mutate v1, evaluate flags, or install structures.

## Consequences

Disposable Dwarf, Merfolk and Human affinity fixtures can qualify placement and crossing behaviour without inventing real regional values. Different authored road-network groups are not implicitly connected across missing land or water. This slice does not establish bridges/pontoons physically, infer roads from terrain elevation, generate culture cores from the global atlas, materialize settlement foundations, assign populations, or evolve defence stages. Global atlas-v2 manifest/codec, material profiles, civil construction, waterways, erosion, ruins, structures and actual geometry remain separate.

## Validation

Six direct tests cover eleven metadata profiles and affinity choices, contiguous core and seam/pole controls, compatible frontiers and 90% regional placement at the integer diaspora cap, cross-tile ownership, impossible/disconnected routes, changed content and canonical replay, and a 4,096-cell deterministic double bake. Existing v1 and earlier additive subterranean/natural exports remain compatible.
