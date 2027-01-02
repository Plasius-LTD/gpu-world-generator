# ADR-0013: Bounded Sparse Subterranean Graph

## Status

- Accepted — portable atlas-v2 slice for #46, no rollout
- Date: 2027-01-02
- Version: 1.0

## Context

The v1 finite wrapped atlas remains immutable. The additive v2 geological layer needs stable sparse subterranean identities, adjacency, groundwater/support/deposit annotations, deterministic ownership and a content-addressed index; all materialization and gameplay authority remain host-owned.

## Decision

- Export a versioned `bakeWorldSubterraneanIndexV2` accepting up to 16,384 explicit trusted finite geology cells and pinned origin-shard, atlas revision, generator version, upstream geology seed/hash and authored formation/support thresholds.
- Use ten-metre horizontal cells and four-metre vertical cells aligned to the existing half-open local-zone grid and 32 m slab boundaries. Require canonical cell indices. X wraps only for six-face adjacency; Z and vertical limits never wrap. Missing cells are not presumed open. Above-ground cells cannot form caves.
- Derive candidate rooms from geological fault evidence, karst in limestone, or volcanism in basalt; groundwater may amplify an existing geological signal. The authored policy selects formation and support thresholds. No unsupported cave excavation, geological data generation, or live mutation occurs.
- Stable addresses determine node IDs, ordered endpoints determine edge IDs; deterministic connectivity yields components and sample-local entrance evidence. Canonical owner tile follows the first edge endpoint. Each tile index identifies owned nodes and edges, cross-tile edge IDs and foreign endpoint references.
- Record potential wet flow only where both linked nodes have explicit water head, from greater head toward lesser. Wet nodes lacking lower wet neighbours are potential pooling locations. Nothing allocates water or chaos stock or infers quantity. Support and approved 16-bit material ID annotations do not execute collapse or generate deposits.
- Canonicalize samples and index records, emit SHA-256 input and content hashes, deep-freeze all exposed records, and validate identity, counts, geometry and profile IDs. Upstream geology hash and seed identify host-authored source; the computed input hash pins the actual supplied samples.

## Consequences

The graph can qualify deterministic cave connectivity and candidate metadata independently of the full v2 bake and rendering/collision materialization. Components labelled sealed mean no entrance in the supplied sample; a larger bake can connect them. Owner IDs do not replace the host's adopted immutable atlas revision or publication controls.

Missing work includes generating geological sample fields from the global atlas, partitioning and stitching large sparse regions to a verified complete graph, geometry subtraction/support models/deposit quantities, physical water and material closure, climate/culture/settlement/route/structure/ruin layers, complete v2 manifest/codec, and actual materialization. This slice does not close #46 or alter v1 or rollout flags.

## Validation

Direct package tests cover lithology and invalid formation, terrain fit, a connected surface entrance, a separate sealed pocket, groundwater and dry negative controls, X wrap and Z non-wrap, canonical tile and negative slab indices, stable cross-tile references, input/content hash and custom-seed identity, malformed/duplicate/out-of-range inputs, and a 16,384-cell deterministic double replay.
