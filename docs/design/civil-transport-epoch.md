# Civil stock and road transport day

See [ADR-0018](../adrs/adr-0018-civil-transport-epoch.md). This is a bounded pure civil daily reducer; it does not grant rights, mutate a world or provide an authoritative economy host.

## Snapshot and schedule

The host pins world ID, atlas revision, regional index content hash, civil revision and source day. The reducer verifies the actual supplied regional result, selected existing settlement IDs and route paths, exact route endpoint/segment consistency and complete condition records for the selected segment union. Every material ID is a positive 16-bit opaque profile reference, with explicit integral warehouse stock and capacity. The host must verify material provenance and authorization separately; the regional culture palette is not an inventory authorization mechanism. Independent overlapping scopes cannot be advanced as separate authorities: the host must own each settlement stock and segment exactly once per day or reconcile a single combined schedule before commit.

The reducer permits exactly one next day and resets each segment's daily remaining throughput to its authored capacity. It accepts a bounded schedule of explicit IDs and zero-based contiguous sequence, sorted canonically. An empty schedule advances the day/reset throughput without generating production, demand, traffic, repairs or wear. All rates and requested quantities are supplied by the host, not inferred from culture, NPCs or elapsed wall time.

## Operations

- **Produce:** actual accepted material is the lesser of requested units and spare warehouse capacity; this is an explicit source.
- **Consume:** actual consumed material is the lesser of requested units and current stock; this is an explicit sink.
- **Transport:** requires existing selected road path endpoints, works in either direction, and transfers no more than available source stock, destination spare stock, or any segment's remaining daily throughput and wear margin. An explicitly closed segment or one at maximum wear blocks movement. Wear per transported unit and capacities are host-authored. Shared road segments share actual throughput/wear, not independent route-label budgets. Transport conserves material stock within the selected scope.
- **Maintain:** requires an existing segment on a selected route and one of that route's endpoints as the authored material source (network relation, not legal rights). Whole material units are consumed up to existing stock and the ceiling of wear divided by authored recovery per material unit. The final unit may recover less than its maximum; recovery never exceeds actual accumulated wear. Repair neither restores today's spent throughput nor clears explicit host closure.

Each operation emits actual applied units, unmet units, deterministic limiting factors and wear added/recovered. All quantities are safe nonnegative integers, and unsafe aggregate arithmetic rejects the whole operation without writes. Ratios use exact integer division even near safe limits.

## Conservation and replay

For each material, `before + produced = after + consumed + maintenance`; transported amount is separately reported, not a source/sink. Maintenance is an explicit consumption sink, not a claim of physical recycling or resource grant. For each segment, `before wear + transit wear = after wear + recovered wear`. Both close exactly; the source snapshot is immutable. The input hash pins the normalized snapshot and ordered schedule, the output hash pins the immutable next snapshot. Seasons use the established four 90-day phases with a two-phase southern offset.

The disposable district example produces ten units, delivers four to one settlement and two to another through a six-unit shared road, reports two unmet local demands, consumes two maintenance units to recover four wear, and cannot reuse exhausted throughput that day. Capacity resets next day; wear persists and can block further transport until an authored repair. Test profiles and rates are fixtures, not production material/culture/fee values.

The implementation has no clocks, storage, flags, provider, title/economy rights, ledger commits, physical mass model beyond declared integer units, individual NPC control, weather-generated production or physical road repair. Full aggregate population/attraction/migration/defence/ruins and work-order effects, natural coupling, global route/catchment reconciliation, actual host scheduler/shadow/CAS/authority/rollout and complete atlas-v2 materialization remain outstanding.
