# Subterranean graph v2

The v2 sparse cave index builds from a disposable or trusted authored set of geological cells. The v1 atlas API and revision are not reinterpreted. See [ADR-0013](../adrs/adr-0013-sparse-subterranean-graph.md).

## Geometry and connectivity

Each canonical sample spans 10 m X/Z by 4 m Y. Horizontal indices start at world origin; the vertical index starts at the existing minimum elevation (-1,024 m). A node belongs to the v1 local zone resolved at the horizontal cell centre; the signed slab index is the floor of its bottom elevation divided by 32 m. Only six shared faces connect: east-west wraps from x=9,999 to x=0, while logical poles and vertical bounds do not wrap. Seam links have one owner and both participating tile indexes contain explicit cross-tile references. Each connected component has a deterministic ID derived from its first sorted node.

Formation potential is the maximum of fault strength, limestone-only karst strength and basalt-only volcanic strength (integer 0–1,000). Groundwater above the cell bottom can increase existing potential by one quarter, capped at 1,000. This is a versioned classification heuristic, not a measured geological or erosion simulation. The caller declares the minimum score. Candidate cells must begin below their supplied surface. A candidate whose top reaches the specified surface is an entrance; other candidates with two adjacent nodes are passages and the remainder are chambers. Missing candidates remain closed for this bake. The sample-local entrance classification is not proof of traversable geometry once materialized.

A linked pair with two different explicit wet heads produces one directed potential water path from the greater to the lower head. Equal-head links are undirected geological adjacency with no inferred flow. A wet cell without a lower wet neighbour is a potential chaos pooling location. The host declares support needs via threshold, and each node retains sorted, validated, approved unsigned 16-bit material profile IDs as deposit references (not quantities). The index never generates resources or water/chaos stock.

## Identity, replay and bounds

The input pins world, schema version, immutable target atlas revision, generator version, upstream geology seed and upstream geology hash. Samples are normalized and sorted by cell identity. Actual normalized samples and authored qualification controls are hashed as input. A second SHA-256 hashes the entire canonical graph payload, including input hash, connected components, edge and tile records. The upstream geology hash is a declared reference, not proof that incomplete sample data reconstructs the full referenced atlas. The host must verify source provenance.

A single call accepts 1–16,384 samples; duplicate cells, invalid metadata, above-limit data, unknown versions and invalid material IDs fail closed. The package has no persistence, clocks, data downloads or feature flag writes. It does not merge separate incomplete graphs or materialize cave volumes. The host must generate a complete source and own version negotiation, partitioning, cross-region reconciliation, collision, mesh/subtraction, support, natural evolution and release.

The test fixture uses six directions, wrapped and normal tile edges, real negative slab indices, a sealed sample component, terrain and geological negative controls, reordered and custom source identity, and the full 16,384-cell bound with 32,512 directed-endpoint edge records representing undirected connections.
