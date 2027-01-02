import { sha256Hex } from "./world-atlas-codec";

/** Standalone v2 natural-state slice, independent of atlas baking and hosting. */
export const WORLD_NATURAL_EPOCH_SCHEMA_VERSION = 2 as const;
/** Per-catchment limit; partition larger graphs in the authoritative host. */
export const MAX_WORLD_CATCHMENT_NODES = 256 as const;
export const WORLD_LIVING_SIMULATION_FEATURE_FLAG = "world.living-simulation.enabled" as const;

/** An explicit outlet exports to the boundary ledger; it never stores stocks. */
export type WorldHydrologyNodeKindV2 =
  "channel" | "lake" | "wetland" | "cavern" | "canal" | "impoundment" | "outlet";

/**
 * One bounded host-authored subcatchment node in a single-downstream, acyclic graph.
 * All amounts are nonnegative safe integers. Water is litres; snow is measured
 * in liquid-equivalent litres. Chaos is host-defined integral spatial-pressure
 * stock. Routing transports it with water, never invents dissipation or energy.
 */
export interface WorldHydrologyChaosNodeV2 {
  readonly id: string;
  readonly kind: WorldHydrologyNodeKindV2;
  readonly downstreamNodeId: string | null;
  readonly waterLitres: number;
  readonly snowWaterEquivalentLitres: number;
  readonly chaosUnits: number;
  /** Authored pooling retention below which the solver does not discharge. */
  readonly retainedWaterLitres: number;
  /** Final liquid storage bound; exceeding it rejects rather than deleting water. */
  readonly storageLimitLitres: number;
  /** Host-authored finite daily liquid transport capacity, zero for blocked flow. */
  readonly dailyDischargeCapacityLitres: number;
  /** Remaining daily capacity; immediate solves must not reset this. */
  readonly remainingDischargeLitres: number;
  /** Required for pooling nodes, null for channels and outlets. */
  readonly poolAreaSquareMetres: number | null;
}

/** Immutable authoritative catchment snapshot to be supplied by a trusted host. */
export interface WorldHydrologyChaosCatchmentSnapshotV2 {
  readonly schemaVersion: typeof WORLD_NATURAL_EPOCH_SCHEMA_VERSION;
  readonly worldId: "origin-shard";
  readonly atlasRevision: string;
  readonly catchmentId: string;
  readonly revision: number;
  /** Zero-based world day; no wall-clock read is performed by either reducer. */
  readonly worldDay: number;
  readonly nodes: readonly WorldHydrologyChaosNodeV2[];
}

export interface WorldHydrologyChaosCatchmentInputV2 {
  readonly snapshot: WorldHydrologyChaosCatchmentSnapshotV2;
  readonly expectedRevision: number;
  readonly expectedAtlasRevision: string;
  readonly expectedCatchmentId: string;
}

/** Trusted per-node daily weather forcing, not a client command or climate generator. */
export interface WorldNaturalWeatherV2 {
  readonly nodeId: string;
  readonly precipitationLitres: number;
  readonly airTemperatureMilliC: number;
  /** Host-authored maximum thaw in the day; applied only above zero Celsius. */
  readonly meltLimitLitres: number;
}

export interface WorldNaturalEpochInputV2 extends WorldHydrologyChaosCatchmentInputV2 {
  readonly toWorldDay: number;
  /** Exactly one forcing record per non-outlet node. */
  readonly weather: readonly WorldNaturalWeatherV2[];
}

/** Exact water ledger, including liquid-equivalent snow and explicit boundary export. */
export interface WorldWaterClosureV2 {
  readonly beforeLitres: number;
  readonly precipitationLitres: number;
  readonly afterLitres: number;
  readonly exportedLitres: number;
  readonly residualLitres: number;
}

/** Chaos stock is preserved by transport; only explicit outlet export leaves this catchment. */
export interface WorldChaosClosureV2 {
  readonly beforeUnits: number;
  readonly afterUnits: number;
  readonly exportedUnits: number;
  readonly residualUnits: number;
}

export interface WorldHydrologyChaosTransferV2 {
  readonly nodeId: string;
  readonly downstreamNodeId: string | null;
  readonly waterLitres: number;
  readonly chaosUnits: number;
}

export interface WorldPoolDepthV2 {
  readonly nodeId: string;
  /** Whole millimetres above the pool base, derived from authored constant area. */
  readonly waterDepthMm: number;
}

/** Canonical, revision-fenced, SHA-256 receipt; the host persists and deduplicates it. */
export interface WorldHydrologyChaosCatchmentResultV2 {
  readonly schemaVersion: typeof WORLD_NATURAL_EPOCH_SCHEMA_VERSION;
  readonly kind: "catchment" | "natural";
  readonly fromWorldDay: number;
  readonly toWorldDay: number;
  readonly northernSeasonIndex: number;
  readonly southernSeasonIndex: number;
  readonly inputHash: string;
  readonly outputHash: string;
  readonly snapshot: WorldHydrologyChaosCatchmentSnapshotV2;
  readonly water: WorldWaterClosureV2;
  readonly chaos: WorldChaosClosureV2;
  readonly transfers: readonly WorldHydrologyChaosTransferV2[];
  readonly pools: readonly WorldPoolDepthV2[];
}

export interface WorldNaturalWeatherDeltaV2 extends WorldNaturalWeatherV2 {
  readonly snowfallLitres: number;
  readonly liquidRainLitres: number;
  readonly meltLitres: number;
}

export interface WorldNaturalEpochResultV2 extends WorldHydrologyChaosCatchmentResultV2 {
  readonly kind: "natural";
  readonly weather: readonly WorldNaturalWeatherDeltaV2[];
}

type MutableNode = { -readonly [Key in keyof WorldHydrologyChaosNodeV2]: WorldHydrologyChaosNodeV2[Key] };
const TOKEN = /^[a-z0-9][a-z0-9._-]{0,127}$/u;
const POOLING = new Set<WorldHydrologyNodeKindV2>(["lake", "wetland", "cavern", "canal", "impoundment"]);
const KINDS = new Set<WorldHydrologyNodeKindV2>(["channel", ...POOLING, "outlet"]);
const compareIds = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;

function token(value: string, name: string): string {
  if (typeof value !== "string" || !TOKEN.test(value)) throw new Error(`Invalid ${name}`);
  return value;
}

function amount(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid ${name}: expected a nonnegative safe integer`);
  // Canonicalize negative zero before hashing or storing the data.
  return value === 0 ? 0 : value;
}

function add(left: number, right: number, name: string): number {
  return amount(left + right, name);
}

function normalizeNode(node: WorldHydrologyChaosNodeV2): WorldHydrologyChaosNodeV2 {
  if (!node || !KINDS.has(node.kind)) throw new Error("Invalid catchment node kind");
  const id = token(node.id, "node id");
  const kind = node.kind;
  const downstreamNodeId = node.downstreamNodeId === null ? null : token(node.downstreamNodeId, "downstream node id");
  const waterLitres = amount(node.waterLitres, "water stock");
  const snowWaterEquivalentLitres = amount(node.snowWaterEquivalentLitres, "snow stock");
  const chaosUnits = amount(node.chaosUnits, "chaos stock");
  const retainedWaterLitres = amount(node.retainedWaterLitres, "retention");
  const storageLimitLitres = amount(node.storageLimitLitres, "storage limit");
  const dailyDischargeCapacityLitres = amount(node.dailyDischargeCapacityLitres, "daily discharge capacity");
  const remainingDischargeLitres = amount(node.remainingDischargeLitres, "remaining discharge");
  const poolAreaSquareMetres = node.poolAreaSquareMetres === null ? null : amount(node.poolAreaSquareMetres, "pool area");
  if (waterLitres > storageLimitLitres || retainedWaterLitres > storageLimitLitres || remainingDischargeLitres > dailyDischargeCapacityLitres) {
    throw new Error(`Storage or discharge limit exceeded at ${id}`);
  }
  if (POOLING.has(kind)) {
    if (poolAreaSquareMetres === null || poolAreaSquareMetres === 0) throw new Error(`Pooling node ${id} requires a positive area`);
  } else if (poolAreaSquareMetres !== null || retainedWaterLitres !== 0) {
    throw new Error(`Non-pooling node ${id} cannot retain a pool`);
  }
  if (kind === "outlet") {
    if (downstreamNodeId !== null || waterLitres || snowWaterEquivalentLitres || chaosUnits || storageLimitLitres || dailyDischargeCapacityLitres) {
      throw new Error(`Outlet ${id} cannot hold stock or route downstream`);
    }
  } else if (downstreamNodeId === null || downstreamNodeId === id) throw new Error(`Invalid drainage termination at ${id}`);
  return Object.freeze({ id, kind, downstreamNodeId, waterLitres, snowWaterEquivalentLitres,
    chaosUnits, retainedWaterLitres, storageLimitLitres, dailyDischargeCapacityLitres,
    remainingDischargeLitres, poolAreaSquareMetres });
}

function orderGraph(nodes: readonly WorldHydrologyChaosNodeV2[]): readonly string[] {
  const byId = new Map(nodes.map(node => [node.id, node]));
  if (byId.size !== nodes.length) throw new Error("Duplicate catchment node id");
  if (nodes.filter(node => node.kind === "outlet").length !== 1) throw new Error("Catchment requires exactly one outlet");
  const parents = new Map(nodes.map(node => [node.id, 0]));
  for (const { downstreamNodeId } of nodes) {
    if (downstreamNodeId !== null) {
      const count = parents.get(downstreamNodeId);
      if (count === undefined) throw new Error("Missing downstream catchment node");
      parents.set(downstreamNodeId, count + 1);
    }
  }
  const ready = [...parents].filter(([, count]) => count === 0).map(([id]) => id).sort(compareIds);
  const result: string[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    result.push(id);
    const downstream = byId.get(id)!.downstreamNodeId;
    if (downstream === null) continue;
    const remaining = parents.get(downstream)! - 1;
    parents.set(downstream, remaining);
    if (remaining === 0) {
      ready.push(downstream);
      ready.sort(compareIds);
    }
  }
  if (result.length !== nodes.length) throw new Error("Catchment drainage contains a cycle");
  return result;
}

function normalizeSnapshot(input: WorldHydrologyChaosCatchmentInputV2) {
  const snapshot = input?.snapshot;
  if (!snapshot || snapshot.schemaVersion !== WORLD_NATURAL_EPOCH_SCHEMA_VERSION || snapshot.worldId !== "origin-shard") {
    throw new Error("Unsupported natural snapshot identity or schema");
  }
  const atlasRevision = token(snapshot.atlasRevision, "atlas revision");
  const catchmentId = token(snapshot.catchmentId, "catchment id");
  if (token(input.expectedAtlasRevision, "expected atlas revision") !== atlasRevision
      || token(input.expectedCatchmentId, "expected catchment id") !== catchmentId) {
    throw new Error("Catchment snapshot identity mismatch");
  }
  const revision = amount(snapshot.revision, "snapshot revision");
  if (amount(input.expectedRevision, "expected revision") !== revision) throw new Error("Stale snapshot revision");
  add(revision, 1, "next revision");
  const worldDay = amount(snapshot.worldDay, "world day");
  if (!Array.isArray(snapshot.nodes) || snapshot.nodes.length < 2 || snapshot.nodes.length > MAX_WORLD_CATCHMENT_NODES) {
    throw new Error(`A catchment requires 2–${MAX_WORLD_CATCHMENT_NODES} nodes`);
  }
  const nodes = Object.freeze(Array.from(snapshot.nodes, normalizeNode).sort((a, b) => compareIds(a.id, b.id)));
  const normalized = Object.freeze({ schemaVersion: WORLD_NATURAL_EPOCH_SCHEMA_VERSION,
    worldId: "origin-shard" as const, atlasRevision, catchmentId, revision, worldDay, nodes });
  return { normalized, order: orderGraph(nodes) };
}

function totals(nodes: readonly WorldHydrologyChaosNodeV2[]) {
  let water = 0;
  let chaos = 0;
  for (const node of nodes) {
    water = add(add(water, node.waterLitres, "total liquid"), node.snowWaterEquivalentLitres, "total water");
    chaos = add(chaos, node.chaosUnits, "total chaos");
  }
  return { water, chaos };
}

function route(nodes: MutableNode[], order: readonly string[]) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  let exportedLitres = 0;
  let exportedUnits = 0;
  const transfers: WorldHydrologyChaosTransferV2[] = [];
  for (const id of order) {
    const node = byId.get(id)!;
    if (node.kind === "outlet") {
      exportedLitres = node.waterLitres;
      exportedUnits = node.chaosUnits;
      node.waterLitres = 0;
      node.chaosUnits = 0;
      if (exportedLitres || exportedUnits) transfers.push(Object.freeze({ nodeId: id, downstreamNodeId: null,
        waterLitres: exportedLitres, chaosUnits: exportedUnits }));
      continue;
    }
    const water = Math.max(0, Math.min(node.remainingDischargeLitres, node.waterLitres - node.retainedWaterLitres));
    if (water) {
      // BigInt intermediate preserves exact integer proportional transport even at safe-number limits.
      const chaos = Number(BigInt(node.chaosUnits) * BigInt(water) / BigInt(node.waterLitres));
      node.waterLitres -= water;
      node.remainingDischargeLitres -= water;
      node.chaosUnits -= chaos;
      const next = byId.get(node.downstreamNodeId!)!;
      next.waterLitres = add(next.waterLitres, water, "downstream water");
      next.chaosUnits = add(next.chaosUnits, chaos, "downstream chaos");
      transfers.push(Object.freeze({ nodeId: id, downstreamNodeId: next.id, waterLitres: water, chaosUnits: chaos }));
    }
    if (node.waterLitres > node.storageLimitLitres) throw new Error(`Catchment storage exceeded at ${id}; reconcile without deleting water`);
  }
  return { exportedLitres, exportedUnits, transfers: Object.freeze(transfers) };
}

function normalizeWeather(input: readonly WorldNaturalWeatherV2[], nodes: readonly WorldHydrologyChaosNodeV2[]) {
  if (!Array.isArray(input) || input.length !== nodes.length - 1) throw new Error("Daily weather must cover every non-outlet node");
  const expected = new Set(nodes.filter(node => node.kind !== "outlet").map(node => node.id));
  return Object.freeze(Array.from(input, (weather): WorldNaturalWeatherV2 => {
    if (!weather) throw new Error("Missing weather forcing");
    const nodeId = token(weather.nodeId, "weather node id");
    if (!expected.delete(nodeId)) throw new Error("Duplicate or unknown weather node");
    const precipitationLitres = amount(weather.precipitationLitres, "precipitation");
    const meltLimitLitres = amount(weather.meltLimitLitres, "thaw limit");
    if (!Number.isSafeInteger(weather.airTemperatureMilliC) || weather.airTemperatureMilliC < -273_150) throw new Error("Invalid weather temperature");
    return Object.freeze({ nodeId, precipitationLitres, airTemperatureMilliC: weather.airTemperatureMilliC || 0, meltLimitLitres });
  }).sort((a, b) => compareIds(a.nodeId, b.nodeId)));
}

function applyWeather(nodes: MutableNode[], forcing: readonly WorldNaturalWeatherV2[]) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  let precipitationLitres = 0;
  const weather = forcing.map((input): WorldNaturalWeatherDeltaV2 => {
    const node = byId.get(input.nodeId)!;
    node.remainingDischargeLitres = node.dailyDischargeCapacityLitres;
    const cold = input.airTemperatureMilliC <= 0;
    const snowfallLitres = cold ? input.precipitationLitres : 0;
    const liquidRainLitres = cold ? 0 : input.precipitationLitres;
    const meltLitres = cold ? 0 : Math.min(node.snowWaterEquivalentLitres, input.meltLimitLitres);
    node.snowWaterEquivalentLitres = add(node.snowWaterEquivalentLitres - meltLitres, snowfallLitres, "snow stock after weather");
    node.waterLitres = add(add(node.waterLitres, liquidRainLitres, "liquid precipitation"), meltLitres, "thaw inflow");
    precipitationLitres = add(precipitationLitres, input.precipitationLitres, "total precipitation");
    return Object.freeze({ ...input, snowfallLitres, liquidRainLitres, meltLitres });
  });
  return { weather: Object.freeze(weather), precipitationLitres };
}

async function receipt(normalized: WorldHydrologyChaosCatchmentSnapshotV2, nodes: MutableNode[], order: readonly string[],
  kind: "catchment" | "natural", toWorldDay: number, forcing: readonly WorldNaturalWeatherV2[] | null, precipitationLitres: number) {
  const before = totals(normalized.nodes);
  const expectedWater = add(before.water, precipitationLitres, "expected water mass");
  const routed = route(nodes, order);
  const after = totals(nodes);
  const residualLitres = expectedWater - add(after.water, routed.exportedLitres, "accounted water mass");
  const residualUnits = before.chaos - add(after.chaos, routed.exportedUnits, "accounted chaos");
  if (residualLitres !== 0 || residualUnits !== 0) throw new Error("Catchment conservation failure");
  const snapshot = Object.freeze({ ...normalized, revision: normalized.revision + 1, worldDay: toWorldDay,
    nodes: Object.freeze(nodes.map(node => Object.freeze(node))) });
  const pools = Object.freeze(nodes.filter(node => node.poolAreaSquareMetres !== null).map(node => Object.freeze({
    nodeId: node.id, waterDepthMm: Number(BigInt(node.waterLitres) / BigInt(node.poolAreaSquareMetres!)),
  })));
  const hash = (value: unknown) => sha256Hex(new TextEncoder().encode(JSON.stringify(value)));
  const [inputHash, outputHash] = await Promise.all([hash({ kind, snapshot: normalized, toWorldDay, weather: forcing }), hash(snapshot)]);
  const northernSeasonIndex = Math.floor((toWorldDay % 360) / 90);
  return Object.freeze({ schemaVersion: WORLD_NATURAL_EPOCH_SCHEMA_VERSION, kind, fromWorldDay: normalized.worldDay, toWorldDay,
    northernSeasonIndex, southernSeasonIndex: (northernSeasonIndex + 2) % 4, inputHash, outputHash, snapshot,
    water: Object.freeze({ beforeLitres: before.water, precipitationLitres, afterLitres: after.water, exportedLitres: routed.exportedLitres, residualLitres }),
    chaos: Object.freeze({ beforeUnits: before.chaos, afterUnits: after.chaos, exportedUnits: routed.exportedUnits, residualUnits }),
    transfers: routed.transfers, pools });
}

/**
 * Solve one dirty catchment without advancing time or resetting its discharge budget.
 * The host remains responsible for selecting authorized snapshots and committing a
 * revision/CAS/idempotency record. Inputs are never mutated.
 */
export async function solveWorldHydrologyChaosCatchment(input: WorldHydrologyChaosCatchmentInputV2): Promise<WorldHydrologyChaosCatchmentResultV2> {
  const { normalized, order } = normalizeSnapshot(input);
  return receipt(normalized, normalized.nodes.map(node => ({ ...node })), order, "catchment", normalized.worldDay, null, 0);
}

/**
 * Advance exactly one natural world day from a pinned snapshot. The caller supplies
 * trusted daily weather; the finite host scheduler may replay bounded catch-up days.
 * No flags, clocks, network, database, authority or world storage are accessed.
 */
export async function advanceWorldNaturalEpoch(input: WorldNaturalEpochInputV2): Promise<WorldNaturalEpochResultV2> {
  const { normalized, order } = normalizeSnapshot(input);
  if (amount(input.toWorldDay, "target world day") !== add(normalized.worldDay, 1, "next world day")) {
    throw new Error("Natural epoch must advance exactly one world day");
  }
  const forcing = normalizeWeather(input.weather, normalized.nodes);
  const nodes = normalized.nodes.map(node => ({ ...node }));
  const { weather, precipitationLitres } = applyWeather(nodes, forcing);
  const result = await receipt(normalized, nodes, order, "natural", input.toWorldDay, forcing, precipitationLitres);
  return Object.freeze({ ...result, kind: "natural" as const, weather });
}
