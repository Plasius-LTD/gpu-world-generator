# ADR-0018: Bounded Civil Stock, Transport and Road Wear Epoch

## Status

- Accepted — portable first civil daily slice for #74
- Date: 2027-01-02
- Version: 1.0

## Context

A living world requires aggregate settlement and infrastructure state to change consistently over shared accelerated days. The existing regional road index defines connected settlement routes and canonical segment identities. The natural reducer defines one-day and opposite-season semantics. Neither is yet an authoritative civil work/economy host.

## Decision

- Export `advanceWorldCivilTransportEpochV2`, a pure versioned one-day reducer over at most 64 settlements, 32 material stocks per settlement, 64 selected routes, 512 segments and 1,024 ordered operations. Require externally trusted world/atlas/regional hash and revision fences, independently verify the supplied regional index hash and validate selected route endpoint/path/segment coherence. Exactly the next day is permitted, including an empty schedule; the host owns clocks, leases, persistence and catch-up.
- Explicitly authored operations are produce (source into warehouse), consume (sink from warehouse), transport (internal transfer along an existing connected road path), and maintain (material sink plus authored whole-unit wear recovery on a segment of an endpoint's route). Each has stable ID, continuous sequence and nonnegative integral units. No wages, gold, taxes, population rules or material production rates are generated.
- Each warehouse stock has explicit integral capacity. Schedules execute in canonical sequence order, partially fulfilling eligible quantities within actual stock/storage, shared per-segment daily throughput, remaining wear margin and explicit host closure. Each operation records applied/unmet quantity and limiting factors. A new day resets capacity only, not wear; at maximum wear a segment blocks transfer. Maintenance consumes only whole available material units necessary for the authored recovery, capped by existing wear. It never restores that day's consumed throughput or clears an explicit host closure.
- Use exact integer conservation: per material, opening plus actual production equals closing plus local consumption plus maintenance; transport remains internal. Per segment, opening wear plus actual transit wear equals closing wear plus recovery. Safe-integer arithmetic and bounded exact BigInt ratio/recovery calculations fail closed on overflow. Output immutable ordered result, material/wear ledgers, canonical SHA-256 input/output hashes, and opposite 90-day seasons.
- The operation request and source are trusted host-authored evidence only. The reducer does not evaluate flags, grant access, infer revenue/provenance, establish territorial rights/maintenance jurisdiction, consume real inventory, mutate terrain or schedule server work.

## Consequences

A disposable district can experience actual inventory delivery, road wear/closure, delayed maintenance, stock shortages and resumed trade, with no implied NPC or permanent individual behavior. The host must still adopt CAS/idempotency, unique stock/segment ownership across regional scopes, authoritative resource provenance/reservations and permissions, occupation/population/migration, work orders/fees/ledgers, physical route wear rendering, coupling to world hydrology/weather, cross-region transport and global reconciliation. This first civil slice does not close site #1691/#1697 or replace natural/feudal authority.

## Validation

Tests build the actual regional road index for three temporary settlements and two overlapping routes, exercise a six-unit shared bottleneck, explicit production/consumption, unmet demand and maintenance recovery, host closure and reverse road direction, exact safe-limit operations and local-only/empty schedule controls. A 1,080-day double replay verifies daily material/wear closure, bounds, opposite seasons and final deterministic hashes.
