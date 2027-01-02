# Bounded settled local precipitation projection (#79)

This v1 presentation projection is a narrow companion to existing
[natural catchment reducer v2](natural-catchment-reducer.md), under
[ADR-0020](../adrs/adr-0020-settled-local-precipitation-projection.md).
The host supplies the exact existing natural advance input and independently
trusted settled evidence. Both hashes are essential: natural output
pins state, while natural input includes canonical per-node forcing.
This pure function re-derives the natural result and rejects mismatched
atlas/catchment/day/revision/hashes. It performs no world write, flag
check, forecast, authority inference or wall-clock access.

Choose one non-outlet node. Supply an explicit half-open rectangular
footprint in the already agreed host local metre frame. Whole-metre
coordinates are bounded to +/-1,000,000, width/depth within 1–100,000
metres; this support represents the full authored rainfall footprint of
the chosen node for this projection, **not** the unrelated pooling area.
No automatic atlas location, mapping or wrapped-world seam ownership is
implied; the caller must resolve its local frame.

Supply at most 64 named, nonoverlapping intervals, each with positive
integer volume and half-open whole world-second offsets [0,86400), in
the natural result's settled target day. Rain/snow phase is checked
against actual natural precipitation; thaw never becomes new rainfall.
The exact integer sum of intervals equals the node's precipitation
litres, otherwise the schedule rejects. A dry day has an empty schedule.
Sorting by start and stable ID is deterministic. Wet periods cannot be
overlaid to double-count mass. Rates are presentation-only numbers:

    intensityMmPerWorldHour = (litres / areaSquareMetres) * (3600 / durationWorldSeconds)

One litre per square metre equals one mm liquid equivalent. Snow is
expressed as liquid-equivalent depth, not physical snow depth. Amounts
remain exact integer litres; rates do not feed a storage ledger.
The existing accelerated calendar has one real hour per world day;
the authoritative host maps current time into world seconds. A renderer
must **not** replay hydrology changes from the displayed interval.

The prepared result is immutable, contains source fences and a SHA-256
presentation receipt. A serialized receipt can be sampled only with
independent trusted current projection hash and atlas/catchment/day/
revision/node expectations; normalized footprint, interval phases, mass,
derived rates and canonical receipt bytes are checked again. A known
local dry time or outside support returns zero intensity; invalid
identity, tampered rates, stale data or malformed time/position reject.
The caller handles unavailable receipt as silent, not assumed fair
weather. This is not a signature or an authorization mechanism.

Tests exercise exact rederived mass/rates, half-open positions and
ends, phase/dry, deterministic reordered replay and serialization,
foreign/stale/forged hash and footprint, bounds/overlap/mass errors.
`npm run build && node --test tests/world-local-precipitation.test.mjs`
and `npm run test:coverage` pass. Full suite 166 tests plus 13 release
policy tests; changed source LCOV lines/functions 100%, branches
97/105 (92.38%). Native particle and environmental audio consumption
is separately qualified; no claim of generated weather, production
local schedules, shelter/collision or global reconciliation here.
