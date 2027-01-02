# Bounded exact physical city stage settlement

Task #76 extends the deterministic city preview, not territorial authority.

## Input and ordering

All input must come from a host that authenticated the actor, validated the
original plan and current title/ACL/territory, checked dynamic conditions,
reserved required material/resources and approved a specific stage. The
`decision: "approved"` field is an internal host decision **not** an
authentication credential or a public API request.

The immutable original `WorldCityPreviewInputV2` contains its independent
source digest, atlas/edit revision, exact material choices and physical plan.
The current `WorldCitySourceV2` contains one bounded 10 × 10 × 32 m slab at
0.5 m or 1 m resolution, current edit revision and editable mask.
The host supplies the exact selected stage receipts, not client-suggested
history. The approval binds work order, unique approval identity, plan and
preview hashes, current revision/source hash and previous selected receipt.

The package recomputes the original preview then replays the selected chain
from the base slab. The next stage must be earthworks, foundation, structure
or finish in that order. Each replay increments the physical slab revision
by one and must exactly match every selected receipt field, including
before/after source, occupancy and collider hashes, changes and material counts.
The current source must match the selected replay in full physical occupancy,
ownership and editable mask. Even an unrelated edit or mask change invalidates
this bounded plan; the host must replan instead of combining unverified changes.

The returned object contains a disposable newly copied slab, native voxel-block
collider and immutable content-addressed receipt. Current environmental fields
are carried through from the current host slab; they are not recalculated
or overwritten with original-plan fields. The caller must independently
validate current hydrology, material provenance, load-bearing physics, resource
state and rights. Physical cell counts are not inventory unit conversions,
costs, consumption or refunds.

## Revalidation and host application

`revalidateWorldCityStageSettlementV2` reruns exact preparation against the
current trusted source and selected receipts and compares the complete proposed
receipt. Use the returned freshly rebuilt source, not supplied caller buffers.
Two proposals from the same snapshot are byte-identical by receipt hash. Only
the host can select the event exactly once by transactionally comparing the
current revision/source/selected receipt and committing its material ledger,
outbox and application records. A repeat against an advanced revision fails
closed. No package-local shadow journal or storage exists.

The approval is not a lease, signature or substitute for re-reading actual
authenticated host state. The host needs to enforce its own uniqueness and
atomic conditional application at the real commit boundary.

## Compensation

`prepareWorldCityStageRollbackV2` requires a fresh separately approved host
decision targeting the currently selected receipt and exact current slab.
It replays the actual complete selected chain, inverts the last stage's exact
before/after cells, verifies the original pre-stage occupancy and collider and
advances the current revision. `revalidateWorldCityStageRollbackV2` compares
the complete returned inverse receipt. The earlier selected records are not
rewritten or erased. The host decides whether/how to run authorized physical
and financial compensation; the package does not refund, salvage, price or
transfer anything. Since the revision advances, continuation of the old plan
fails; a new approved preview is required.

## Executable qualification

`tests/world-city-stage-settlement.test.mjs` uses the existing two-house
native preview fixture at the east-world boundary, with real hill cut,
depression fill, connected road, open entrances and voxel collider. Four
stages change 2/18/28/4 cells. The actual collision occupancy reaches
500/518/546/550 solids; the finish inverse gives 546 and matches the original
pre-finish collider, at a fresh revision. Source, plan, receipt chain and
before/after hashes are independently reproduced. Identical proposals and
revalidation produce equal receipts. The final occupancy hash is
`94acfcb663b1847687d20c6ff539302af0c6aa6a449290594e08a677c5e0e223`
and the actual final collider hash is
`3c9698e65bf4af83be2eec967289f94401b9917afddaf5fc1ea36418a106cac0`,
matching the previous physical preview. The finish inverse collider hash is
`9d2b5a3a3734dee5615a19a686e8a91a1cd6796f08e732bcef07849a8e63637d`.
The 0.5 m fixture reports 0.125 m³ cell
volume; empty dry earthworks still advances its approved physical revision.

Negative controls include denied/canceled approval, missing/unselected or
malformed chain, foreign work-order/atlas, stale source/revision, prior hash,
duplicate approval, unsupported structure, protected-mask and unrelated source
changes even with a newly supplied hash, tampered receipts and invalid rollback
target. An advanced/compensated revision cannot silently reapply the old stage.
Tests exercise actual package public exports; v1 atlas remains unchanged.
