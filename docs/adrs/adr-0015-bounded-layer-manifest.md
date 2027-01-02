# ADR-0015: Verified Bounded Layer Composition

## Status

- Accepted — portable partial atlas-v2 composition slice for #46
- Date: 2027-01-02
- Version: 1.0

## Context

An immutable v2 revision must retain v1 compatibility, pin its cumulative layers and reject mismatched or modified content before a destination consumes it. Existing natural, cave and regional civil package reducers produce independently deterministic, bounded results. They do not yet produce a complete global v2 atlas or physical materialization.

## Decision

- Export `composeWorldAtlasLayerManifestV2`, a partial versioned composition requiring an externally trusted distinct target revision and source pins. The v1 manifest evidence supplies the original checksum, diagnostics, overview and tile-index bytes. Validate canonical topology, complete 5,000-row index and overview order, paths, byte lengths, SHA-256 hashes and the existing v1 checksum formula. Leave immutable v1 assets unchanged; verify index references but do not download or verify each referenced tile body.
- Require pinned geology seed/hash, terrain hash, exact independently trusted normalized cave and regional input hashes, and one through sixteen distinct natural input hashes/catchment identities for one target world day. Rebuild cave, regional and natural results from supplied authored inputs; compare the entire claimed record with the independently replayed record, not just a self-declared output checksum. Reject wrong atlas/generator/world/day/identity or modified content even when a caller recomputes a false output hash.
- Compose an immutable SHA-256 payload with fixed layer-order version and eight cumulative stages: geology; subterranean; hydrology; settlement foundations; routes/surfaces; canonical structures; ruin/wear/natural deltas; ordered edits. The manifest qualification is explicitly `bounded-layer-slice`; missing global bake, material profile index, structure kit index, physical materialization and global natural reconciliation are declared. Never present it as complete or publishable atlas-v2.
- Export `selectWorldAtlasLayerDescriptorsV2`, which requires a separately trusted manifest hash and atlas revision, verifies all result contents and natural receipts, and selects one canonical tile and signed 32 m cave slab. Cave records include owned nodes, intersecting edge records and foreign tile/slab endpoint references; civil surface descriptors include owned settlements, intersecting road segments and related route IDs. Natural receipts remain unlocated references, not invented tile assignments. Reject selection above a host-chosen descriptor budget of at most 1,024, never truncate silently.
- Return deeply immutable content-addressed results. The package reads no clock or persistent storage, evaluates no world access or flags, and neither creates geometry nor mutates an atlas/save.

## Consequences

The host must source independently trusted pins, verify full asset bodies and complete source provenance, establish global catchment ownership/disjointness and material/structure/civil authority, and perform negotiated complete v2 cutover only after all remaining layers and materialization gates. The bounded composition is useful for disposable deterministic integration and seam/ownership evidence; it is not an authority system, deployment artifact, read negotiation contract or scene assembly implementation.

## Validation

Tests use disposable synthetic legacy index metadata (not a completed worldwide v1 tile bake), independently computed cave/civil and natural results, explicit source/checksum pins, canonical repeated composition, malformed and rehashed false inputs, bounded tile/slab and seam references, and tampered bundle rejection. All prior v1 and bounded v2 APIs remain unchanged.
