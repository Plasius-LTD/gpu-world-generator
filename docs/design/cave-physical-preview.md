# Local cave physical materialization preview

See [ADR-0017](../adrs/adr-0017-cave-physical-materialization.md). The result is a disposable voxel/collision evidence slice, not a global cave bake or an authoritative world edit.

## Bounded loaded evidence

The host pins a verified `WorldSubterraneanIndexV2` content hash and selects at most 32 nodes. It supplies up to four existing local cell-centred voxel slabs, each with separately trusted source hash, current edit revision, exact canonical address and editable mask (1 admitted, 0 protected/unknown). The preview verifies the actual graph and slab hashes and works on copies. All sources must share 1 m or 0.5 m cell resolution. Selected graph nodes with groundwater or potential chaos pooling reject; this dry preview does not prove wet conservation. The source environmental fields remain unchanged context.

## Geometry, support and physical connectivity

Each cave graph cell is 10 m horizontally and 4 m vertically. A host specifies centred chamber width/height and passage width/height in source-cell units, with a retained margin in each graph cell. A passage is a rectangular cardinal connector between actual selected graph edge endpoint centres. X wraps canonically; Z and Y never wrap. Openings not represented by selected graph edges remain closed. Surface entrance geometry is not established by this fixture. Every carved cell and every face neighbour must be in the supplied loaded window; adjacent liquid rejects in addition to liquid within the excavation.

The caller supplies explicit cuttable and support material allowlists using existing voxel material IDs, not invented v2 material profiles. Actual occupied cells are removed only through admitted editable masks, within finite cell budgets. Ambiguous density/material occupancy, protected/unknown cells, liquid, missing source or unapproved material fail closed without writes. Dry air already present can be retained only when admitted by the mask.

Support columns are authored by node ID and grid offset from chamber centre. Required-support graph nodes must receive a column. Each column occupies carved air through chamber height and must touch retained admitted solid floor and ceiling. Overlapping, unsupported and passage-blocking columns reject. An independent cardinal flood over the remaining real air connects the selected chamber centres and every remaining carved air cell. This is contact evidence, not structural engineering or load/collapse simulation.

## Collision stitching and receipts

The exact ordered before/after density/material deltas are replayable on the source. Occupancy and collider hashes are emitted per slab, plus plan and preview receipts. New air/solid values use negative/positive half-cell density; unchanged source evidence is preserved. Physical volume is exact changed cell count times voxel size cubed, not a stock reservation or ore/deposit grant. The maximum carved-cell count is 16,384 and exposed collider faces are preflight bounded at 60,000 across all supplied slabs.

The existing voxel-block collision mesher consumes all supplied neighboring chunks. At X wrap, only a translated neighbor bounds view is used to query adjacent solids; canonical source IDs/ownership remain unchanged. Adjacent signed Y slabs use their normal bounds. Internal solid-solid faces are suppressed and the resulting summed exposed-face count must equal an independent occupancy preflight. Faces outside the loaded window remain preview boundary faces; no claim is made about unloaded terrain.

The 1 m fixture uses actual voxel occupancy of three loaded slabs, three rooms and two passages: exactly 128 rock cuts, two support voxels, 126 connected air cells, horizontal wrapped and vertical signed slab crossings. Tests verify physical air openings and retained surrounding solids, absence of outward internal collider faces, actual exact staged delta replay, 0.5 m replay and fail-closed controls. Full global atlas-v2 materialization, source permits/rights, wet hydrology and chaos closure, material/structure profile linking, structural loads and persistent application remain separate.
