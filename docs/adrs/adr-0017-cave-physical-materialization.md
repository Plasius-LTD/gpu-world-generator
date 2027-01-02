# ADR-0017: Bounded Physical Cave Materialization Preview

## Status

- Accepted — portable dry physical cave slice for #46, no rollout
- Date: 2027-01-02
- Version: 1.0

## Context

The sparse subterranean graph can establish candidate topology and ownership but cannot establish physical passage or collision. Existing cell-centred voxel occupancy, pinned editable-mask evidence and the package collision mesh can qualify real cave geometry over a bounded set of loaded neighboring slabs without inventing a second terrain generator or world authority.

## Decision

- Export `previewWorldCavePhysicalMaterializationV2` consuming an externally pinned verified v2 subterranean index, atlas revision, up to 32 selected graph nodes and at most four loaded canonical local slabs sharing 1 m or 0.5 m resolution. Reuse the prior local occupancy/mask/source-hash and edit-revision contract; copy inputs and verify the actual hashes.
- Convert selected graph cells to explicit authored centred chamber dimensions and six-face connected passage volumes. Dimensions are input policy in grid cells, not canonical geological constants. Only selected verified graph edges are carved; require actual loaded destinations and face neighbours, and prove the resulting air cells form a connected component reaching all selected room centres. No surface access, unrestricted source discovery or global connectivity is inferred.
- Carve only dry, known editable cells of an explicit cuttable existing voxel-material palette. Reject graph groundwater/chaos-pool evidence, liquid within or adjacent to excavation, missing slabs, protected/unknown or ambiguous occupancy, unapproved material and finite budgets. Existing air may remain only with admitted mask. No material quantity is invented; removed cells and exact grid volumes are evidence only.
- Accept explicit support columns from an approved solid palette inside selected chambers. Nodes flagged as support-required must receive a column. A column must have retained known solid floor and ceiling contacts, cannot overlap another or sever air connectivity. This is physical contact and connectivity, not structural load/collapse simulation.
- Output exact density/material deltas, disposable final voxel chunks and the existing voxel-block collision meshes. Canonical X wrapping and signed Y slabs share real face-adjacent occupancy; translated render-space neighbor views at the wrapped seam are used only for the collider adjacency query, never for ownership. Preflight the finite exposed-face budget, then verify emitted face counts match the independently counted loaded-neighbor faces.
- Hash normalized source/plan, slab occupancy, collision and full preview receipts. Preserve v1 APIs and prior v2 slices. No persistent mutation, world access/rights, flag changes, wet hydrology, provider, publication or production action.

## Consequences

The bounded fixture qualifies actual air connectivity, retained rock, support contacts and stitched collider faces across real local slab boundaries. The complete atlas-v2 physical materializer, geological sample generation, approved v2 material/structure kits, true surface entrances, global partition/stitching, water/chaos/material closure, structural loads, terrain authority and live world edit journals remain outstanding. Unloaded neighbors are not validated and separate physical terrain admission is mandatory.

## Validation

A disposable graph with three chambers and two passages occupies three loaded slabs at the east-west seam and across signed slab -2/-1. The 1 m fixture cuts exactly 128 rock cells, installs two support cells and retains 126 connected air cells. Tests verify actual opening/retained stone samples, absence of outward collider faces at loaded seams, independent before/after buffer replay, finer 0.5 m replay, pinned source/graph identity and negative wet/unknown/missing/support/connectivity/budget cases.
