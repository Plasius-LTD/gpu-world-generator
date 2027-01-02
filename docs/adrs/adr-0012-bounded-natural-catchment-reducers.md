# ADR-0012: Bounded Natural Catchment Reducers

## Status

- Accepted — portable reducer slice for #47, no rollout
- Date: 2027-01-02
- Version: 1.0

## Context

Authoritative natural epochs require conservative water and chaos accounting. The published finite v1 atlas is immutable; full v2 baking and materialization (#46 and #48) are not yet delivered. A narrowly versioned natural-state reducer can be qualified without generating a new atlas, modifying stored flags, or installing an authority service.

## Decision

- Export the standalone v2 snapshot, `solveWorldHydrologyChaosCatchment()` and `advanceWorldNaturalEpoch()` contracts from this package. They consume a host-authored graph, trusted weather forcing and explicit identity/revision fences. Both are deterministic from the same input and issue canonical SHA-256 receipts. They mutate no input, read no clock, network or storage, and do not authorize callers.
- The slice bounds a single catchment to 2–256 nodes with one declared external outlet and one downstream connection per non-outlet node. All nodes must reach the outlet without cycles or unknown terminations. This is a first directed routing slice, not a claim that all atlas waterways are single-downstream.
- Water is integer litres (including snow's liquid-equivalent volume). Chaos is an integral spatial stock supplied by the trusted host. Transfer water up to the remaining host-authored daily discharge budget above the authored pooling retention. Carry chaos in proportion to water transported; use exact integer arithmetic for transfers and account for all outlet exports. Dry or blocked nodes retain stock. No invented dissipation, TIS variables, energy creation, or mana are involved. Pool surface depth derives from constant authored area; real terrain-dependent depth is future work.
- An immediate dirty solve does not advance time or reset daily discharge, so repeated legitimate solves cannot transport more than that day's remaining allowance. The daily epoch resets the allowance and advances **one** day only. Weather comes from a trusted per-node forcing record; freezing-temperature precipitation adds snow and positive-temperature forcing melts snow up to the supplied limit. No temperature generator or implicit source/sink is assumed.
- Finite storage overflow, invalid identities, stale revisions, invalid graph topology, unknown schema, or unsafe arithmetic reject without partial writes. Every receipt closes water and chaos within exact integer arithmetic. The host must still enforce leased authority, idempotency, CAS, atlas pinning and rollout flags. Identical replay on the same input is reproducible; stale application to a newer snapshot rejects.

## Consequences

- The package can qualify seasonal rainfall/snowmelt, blocked versus flowing water, pooling depth and transported chaos before the complete atlas-v2 host is assembled.
- The actual server still owns the active catchment set, dirty event attachment, daily validation, seasonal/global reconciliation, persistent event journaling, outage catch-up bounds, and production flag evaluation. No client-authoritative advancement or public rollout is permitted.
- Erosion, sediment transport, existing liquid-water freeze, evaporation, changing channels, cave support/collapse, multi-edge/terrain-derived graphs and their physical/provenance effects are not implemented by this slice. It does not close #47 or supersede canonical v2 design.

## Validation

Tests import the published package entry point and replay a disposable 1,080-day forcing series twice, verify opposite 90-day seasons, exact stocks/exports, immediate budget preservation, identity/revision mismatch, invalid/cyclic graphs, overflow, and exact near-limit arithmetic. The fixture is not a pinned full v2 atlas or a measured production runtime.
