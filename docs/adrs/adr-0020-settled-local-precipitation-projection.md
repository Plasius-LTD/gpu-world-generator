# ADR-0020: Project settled precipitation without generating weather

Status: Proposed, tracked by #79 (part of #47 / site #1691).

## Context

A natural day already accepts host-authored per-node temperature and
precipitation and returns conservative liquid rain, liquid-equivalent snow
and thaw results. The input hash binds the weather; the output hash binds
the settled catchment snapshot. Neither annual climate atlas summaries nor
the existing particle effects define subday timing or local intensity.

## Decision

Expose a bounded read-only v1 local presentation projection. Re-run the
existing authoritative-input v2 natural reducer and compare both hashes,
atlas, catchment, target day and current trusted settled revision. The
host explicitly supplies one rectangular whole-metre support footprint
for the chosen node and up to 64 non-overlapping intervals whose integer
litres exactly cover that node's settled precipitation, with matching
rain/snow phase. Rate derives from litres, support area and world-second
duration; no random timing, rain type, climate forecast or extra water.

Prepare immutable, canonically ordered SHA-256 evidence; sampling requires
independent current host expectations and revalidates the normalized
footprint, interval structure, derived rates and receipt hash. Use
half-open spatial and temporal bounds, an explicit dry/outside result,
and fail-closed rejection for inconsistent or stale data. The consumer
owns mapping the host clock into the existing accelerated one-real-hour
world day. Positions are in the supplied local frame, not automatically
georeferenced atlas positions.

## Consequences

A scene can derive local particle count and acoustic intensity from a
verified committed day, and stop at the authored interval end. The
projection does not grant a client the right to commit weather, schedule
new storms, infer shelter, mutate mass/storage, or replay the hydrology
change. An authoritative host must pin the committed natural and
presentation receipts and provide its actual spatial transform/current
clock. Collision and renderer/audio package owners remain separate.
No production flags, storage, network, grants or scheduler changes.
