# ADR-0019: Exact City Stage Settlement Candidates

## Status

Accepted for the bounded physical implementation candidate (#76).

## Context

The four-stage city preview proves physical contact and exact density/material
changes, but a preview cannot be accepted as a work order. A host needs to
validate one approved physical stage against the actual current source and
selected history without substituting approximate edit brushes or creating
another territorial authority.

## Decision

- Reuse canonical city slab snapshot and occupancy/source hashing, the existing
  deterministic four-stage plan and voxel-block collider. The package consumes
  authenticated host-approved stage evidence, never player self-approval.
- Recompute the original pinned preview and all selected preceding stages.
  Verify each complete immutable receipt (including actual changes and material
  counts), current revision, full occupancy and editable-mask hash, work-order
  identity, approval uniqueness and previous selected receipt pin. Reject
  foreign, stale, unsupported, denied, canceled or malformed evidence.
- Return one exact physical candidate with immutable receipt, disposable
  after-slab and current native collision. The receipt binds the exact before
  and after revision/occupancy/source/mask/collider, stage sequence, changes
  and physical per-material removal/installation counts. Never mutate input.
- Revalidation rebuilds the candidate and compares the full supplied receipt.
  A repeated identical snapshot produces the same hash; the durable host must
  atomically compare/select once. Current source fields are copied rather than
  reapplying old environmental fields. No new hydrology or resource solver.
- Explicit separately host-approved rollback can invert only the currently
  selected stage, verifies the preceding occupancy/collider, and advances
  rather than rewinds the physical edit revision. The old plan cannot continue
  across compensation without reapproval and new preview. No financial
  compensation, salvage, fees, rights or ownership conclusions.

## Consequences

The physical stage can be revalidated at an actual host commit boundary.
This does not implement that boundary: durable authority, transactions, ACL,
material provenance/reservations, dynamic hydrology/cultural policy and actual
application across storage remain the authenticated host's responsibility.
Do not submit these candidates to a legacy approximate radial-edit journal.
No live state or v1 contract is changed.

See [exact stage design](../design/city-stage-settlement.md).
