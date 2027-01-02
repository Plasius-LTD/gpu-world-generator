# Natural catchment reducer v2: first portable slice (#47)

Living simulation, layered atlas and persistent atlas rollout controls remain host-owned. This package evaluates none of the flags and never changes a world. See [ADR-0012](../adrs/adr-0012-bounded-natural-catchment-reducers.md).

## Data and deterministic routing

The host supplies the immutable atlas identity, catchment ID, current revision and world day, along with a finite node list. Each node carries liquid, liquid-equivalent snow, host-defined integral chaos stock, retention and storage limits, authored daily and remaining discharge budgets, and one downstream node. Pooling kinds are lake, wetland, cavern, canal and impoundment; channel sites cannot retain a pool. The unique outlet is an explicit zero-storage boundary ledger. Cycles, orphan connections and incorrect identity/revision fences fail closed. Node and weather records are canonicalized in lexical ID order.

For each node in deterministic upstream-first order:

1. `outflow = min(remainingDischargeLitres, max(0, waterLitres - retainedWaterLitres))`.
2. Transfer `floor(chaosUnits × outflow / waterLitres)` integral chaos units; zero water implies zero transfer. Integer remainder stays at the source. The receiver adds both values; the sender reduces its remaining allowance. No chaos is destroyed in this reducer; a fast connection disperses stock downstream and a blocked connection retains it.
3. An outlet records water and chaos as exported boundary quantities. Final liquid inventories over their supplied storage limit reject the solve rather than silently overflowing, clipping or losing matter.
4. Pool depth in whole millimetres is `floor(waterLitres / poolAreaSquareMetres)` under the supplied constant-area approximation (one litre per square metre is one millimetre).

`solveWorldHydrologyChaosCatchment` uses the remaining allowance from the current authoritative day. `advanceWorldNaturalEpoch` accepts exactly the next day, with one trusted `WorldNaturalWeatherV2` record per non-outlet node. It restores the daily discharge allowance, transfers cold precipitation to snow, adds warm precipitation to liquid, and melts existing snow above zero Celsius up to that day's supplied melt limit. Northern season index is `floor((worldDay mod 360) / 90)`; southern index is offset by two. The reducer does not generate or fetch weather.

The receipt returns sorted immutable state, ordered transfers, pool depths, from/to day and season, exact source/sink accounting, and SHA-256 input/output hashes. The input hash includes the normalized snapshot, operation kind, target day and canonical forcing. Water closure includes both snow and liquid: `before + precipitation = after + exported`. Chaos closure is independent: `before = after + exported`.

## Qualification and limitations

`npm run build && node --test tests/world-natural-epoch.test.mjs` exercises the actual written ESM public entry, including deterministic 1,080-day replay, pool retention, blocked and connected flow, bounded daily thaw, wrong atlas/catchment/revision and schema, missing edges, cycles, invalid forcing, unsafe arithmetic and storage overflow negative cases. `npm run test:coverage` adds all prior atlas and package regression tests.

The weather series and graph are authored disposable examples, not the production atlas. The solver does not infer flow from terrain or apply game edits. Full atlas v2 (#46/#48), erosion, sediment, freeze of existing surface water, channel migration, caves/collapse, dynamic topology, global reconciliation and bounded host leases/catch-up/event commits are still needed before #47 overall completion. It must not be used as a replacement for the authoritative host, production access or staged rollout controls.
