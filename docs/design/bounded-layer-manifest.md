# Bounded atlas-v2 composition

See [ADR-0015](../adrs/adr-0015-bounded-layer-manifest.md). This is a partial deterministic integration receipt, not a complete v2 manifest admitted by a production endpoint.

## Inputs and provenance

The host pins a new atlas revision, generator version and existing origin-shard v1 checksum. Composition verifies legacy manifest topology and references, full overview/tile-index bytes (each at most 8 MiB), canonical 5,000-entry order and referenced path shape, and replays the legacy checksum formula with the supplied diagnostics. Referenced tile bodies are not downloaded or verified by this function. The old revision is left intact.

The host supplies the bounded geology and regional terrain samples together with exact trusted input hashes and declared upstream geology/terrain source pins. Composition independently runs the existing cave and civil reducers and compares their full outputs with the supplied candidate records. For 1–16 distinct natural catchments it requires a trusted expected input hash, catchment ID and common target world day; the daily reducer is independently replayed and its full receipt compared, including stock ledgers. Source identity pins must originate from the trusted host. Declared upstream geology/terrain hashes by themselves do not demonstrate that an incomplete regional sample is a complete source atlas; independent normalized input pins prevent changing samples unnoticed.

All components must use the same target world/atlas revision, matching applicable generator version and daily epoch. Natural catchment node IDs are scoped to each catchment; no global ownership or cross-catchment conservation is established by these local receipts.

## Fixed cumulative order and content

The manifest records the fixed eight layer order, v1 base reference and preserved topology, content-addressed cave/civil references, natural input/output/full receipt hashes and common world day. It has `qualification: "bounded-layer-slice"` and explicitly identifies missing global bake, materials, structure kit, physical materialization and global natural reconciliation. Hashes use the canonical package JSON record order. No save, flag, clock, database, storage writer, network or authority operation exists.

## Bounded descriptor selection

A caller with an independently pinned manifest content hash can select exactly one canonical (not implicitly wrapped) tile and valid signed 32 m slab. The bundle's manifest and all referenced result hashes are checked first. Cave nodes in the selected tile/slab are returned as owned records; crossing edges include references to the foreign tile/slab endpoints, not ownership duplication. The civil surface selection returns settlement descriptors and intersecting road segment records plus route IDs; it does not presume vertical placement. Natural references are non-spatial. The descriptor budget includes all returned descriptors and references, at most 1,024; overflow rejects without a partial result. The selection has its own reproducible SHA-256 receipt and deeply frozen records.

The caller must still resolve/clamp exact geometry and collision, materialize physical layers, verify canonical asset bytes and authorization, and use a complete negotiated atlas version. The tests use synthetic legacy metadata and disposable regional/cave/day inputs to exercise positive and negative composition, not a full v2 bake or rollout.
