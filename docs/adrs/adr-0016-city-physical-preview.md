# ADR-0016: Bounded City Physical-Contact Preview

## Status

- Accepted — disposable physical construction slice for #46
- Date: 2027-01-02
- Version: 1.0

## Context

Territorial construction requires terrain fit, cut/fill, foundation and collision evidence ahead of any authoritative quote or staged work order. The atlas and civil index alone do not establish physical support. Existing voxel occupancy and collision APIs can qualify a bounded dry-land fixture without creating a second terrain or authority system.

## Decision

- Export `hashWorldCityPreviewSourceV2` and `previewWorldCityConstructionV2`. Accept one trusted cell-centred 10 m × 10 m × 32 m voxel slab at 1 m or 0.5 m resolution, with canonical local zone, signed slab ownership, atlas/edit revision, occupancy digest and explicit host editable mask. Unknown or protected cell edits fail; no cross-slab work or external support assumptions are allowed. One-cell horizontal margin preserves the destination boundary.
- The caller specifies bounded half-open rectangular plots, exact foundation cells, entry columns, explicit structure solid cells and a connected flat road. Approve only existing solid voxel-material IDs from the supplied allowlist. Cut only explicit approved editable material; count exact occupied grid cells and grid volume. The source remains untouched.
- Apply dry earthworks first: cut approved terrain above the foundation level, fill intervening dry air from existing contiguous support, reject liquid/ambiguous occupancy/missing support or exceeded cut/fill budgets. Next place foundation solids with terrain contact, then explicit structures, then road finish cells. Every structure component must have six-face connectivity to its own foundation. Every plot entry must open onto the same-level connected road with declared clear headroom; reject overlapping works, blocked doors and unsupported components.
- Return ordered immutable stage cell-change records, exact per-material cut/fill/installation counts and volume evidence, occupancy/plan/collision/preview hashes, and the actual existing voxel-block collision mesh from the disposable final occupancy. Preserve base environmental fields as context, not recomputed physics/resource fields. Typed chunk buffers are caller-owned disposable copies, with occupancy pinned by the receipt.
- This is a physical-contact dry-run only. It makes no claims about structural loads or stability, complete hydrology/chaos, external slabs or crossing clearance, cultural/rights compliance, financial reservations, fees, titles, provenance-ledger admission, construction work-order authority or live state. The host must perform those separately.

## Consequences

A real local city layout can be independently checked with actual occupancy and collision evidence, rather than only a descriptor or decorative geometry. Cross-slab/cross-tile foundation/road engineering, actual material-profile/structure-kit linkage, physics/resource updates, load-bearing structural simulation, authoritative edit journals and staged world application remain future work. No v1 API changes, flag evaluation, storage writes or releases are performed.

## Validation

The disposable fixture uses actual existing voxel chunk and collision APIs at the east-world boundary with two supported houses, open entries, one connected road, hill cut and depression fill. Replay, exact material/volume counts, real collider occupancy and both voxel resolutions are verified. Negative controls reject masked/unknown cells, invalid materials, liquid/ambiguous/floating terrain, unsupported/overlapping structures, blocked doors, disconnected roads, stale pins and out-of-bounds margin.
