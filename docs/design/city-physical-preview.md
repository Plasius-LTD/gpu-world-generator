# Bounded city physical-contact preview

See [ADR-0016](../adrs/adr-0016-city-physical-preview.md). This is a disposable voxel occupancy/collision qualification tool, not a construction quote or an authoritative world command.

## Pinned source and spatial limits

The source is one existing `VoxelChunk` with cell-centred density/material buffers (not the v1 vertex-lattice surface samples). It must match the canonical 10 m local zone and signed 32 m vertical slab, including chunk key, bounds, resolution (1 or 0.5 metres) and coordinate convention. The host supplies source atlas/edit revision and editable mask (1 editable, 0 protected/unknown, including protected air). SHA-256 pins normalized identity, occupancy and mask; external host admission is still required. The source is copied and never modified. Environmental fields are copied as base context and are not recomputed.

All work is planned in local integer cell coordinates. One cell protects the horizontal margin, so no unobserved neighbour slab is used as clearance or support evidence. Rectangular half-open plots cannot overlap each other or road columns. Foundation and road surfaces use the same authored level for this slice; no slopes, ramps, bridges, pontoons or external route claims are generated. Material IDs are existing voxel materials, from a caller-approved explicit solid allowlist; no new v2 material profile is invented.

## Physical stage calculation

1. **Earthworks:** Each work column is inspected for liquid or ambiguous occupancy; either rejects rather than moving water. The target prepared terrain is immediately below the authored foundation/surface cell. Approved solid terrain above target is cut within the host budget and mask, and dry gaps above the existing supported terrain are filled within the host budget. Required contiguous foundation support depth is verified against source solid occupancy; unknown/unloaded support rejects.
2. **Foundation:** A dry air cell receives the approved foundation material only if it contacts solid prepared terrain.
3. **Structure:** Explicit authored solid cells must lie inside their own plot and above foundation. Every connected component must join a foundation through six-face contact; unsupported floating components and collision reject. Empty cells are real openings.
4. **Finish:** Road cells receive their approved surface material on supported dry prepared terrain. Road columns form one cardinally connected set, and each plot entry sits on the boundary adjacent to the same-level road. Authored headroom must remain air above all road cells and entries.

Stage receipts record before/after density and material and the resulting occupancy digest, allowing exact staged buffer replay. New solid/air samples use positive/negative half-cell density. The exact volume is changed cell count × voxel size cubed, not mesh-estimated material volume or mass. Cut/fill and installed material counts are descriptive physical evidence only; this function does not reserve/salvage/refund resources or price a quote. Any error rejects the complete preview without writes.

The final geometry evidence uses the existing `buildVoxelCollisionMesh` directly on the copied occupancy; it emits indexed exposed-block collider faces, not a decorative bounding box. Mesh/hash and final occupancy/preview hashes permit independent replay. The typed output density and material buffers are disposable caller-owned copies; mutation after return invalidates the occupancy receipt. The preview does not prove actual load-bearing structural safety or neighbour-collider seam suppression, hydrology/chaos closure, rights, entitlement, cultural rules, resource provenance, persistence or release eligibility.

## Test fixture

At the bounded east-world local slab, two 3×3 house foundations and two-layer walls leave actual open door cells; one central four-cell road connects them. At 1 m, one hill cell is cut, a depression receives one fill cell, 18 foundation cells, 28 structure cells and four road cells are added. The existing collider reports exactly 550 solid cells including the base terrain. The 0.5 m fixture verifies exact 0.125 m³ cut/fill. Reordered source metadata, plots, structure cells and road input produce identical hashes. Negative tests reject blocked, protected, unsupported, liquid and disconnected layouts.
