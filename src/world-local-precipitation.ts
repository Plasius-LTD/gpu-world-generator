import { sha256Hex } from "./world-atlas-codec";
import { advanceWorldNaturalEpoch, type WorldNaturalEpochInputV2 } from "./world-natural-epoch";

/** Read-only projection of one host-scheduled, settled natural day. */
export const WORLD_LOCAL_PRECIPITATION_SCHEMA_VERSION = 1 as const;
export const WORLD_PRECIPITATION_DAY_SECONDS = 86_400 as const;
export const MAX_WORLD_PRECIPITATION_INTERVALS = 64 as const;
const MAX_COORDINATE_METRES = 1_000_000;
const MAX_EXTENT_METRES = 100_000;
const TOKEN = /^[a-z0-9][a-z0-9._-]{0,127}$/u;
const HASH = /^[0-9a-f]{64}$/u;

export type WorldPrecipitationPhase = "rain" | "snow";
export interface WorldPrecipitationFootprint {
  readonly footprintId: string;
  /** Host-owned local metre frame; no global atlas coordinate claim. */
  readonly minXMetres: number;
  readonly minZMetres: number;
  readonly maxXMetres: number;
  readonly maxZMetres: number;
}
export interface WorldPrecipitationInterval {
  readonly intervalId: string;
  /** Whole in-world seconds in the already-settled target day, half-open. */
  readonly startWorldSecond: number;
  readonly endWorldSecond: number;
  readonly phase: WorldPrecipitationPhase;
  readonly precipitationLitres: number;
}
export interface WorldPrecipitationCommittedEpoch {
  readonly atlasRevision: string;
  readonly catchmentId: string;
  readonly worldDay: number;
  readonly revision: number;
  /** Both hashes are required: input binds weather; output binds settled state. */
  readonly inputHash: string;
  readonly outputHash: string;
}
export interface WorldLocalPrecipitationInput {
  readonly naturalEpoch: WorldNaturalEpochInputV2;
  /** Trusted host's current committed receipt, not authority inferred from request. */
  readonly expectedCommitted: WorldPrecipitationCommittedEpoch;
  readonly nodeId: string;
  /** Entire explicitly authored weather support footprint for this node. */
  readonly footprint: WorldPrecipitationFootprint;
  readonly intervals: readonly WorldPrecipitationInterval[];
}
export interface WorldLocalPrecipitationProjection extends WorldPrecipitationCommittedEpoch {
  readonly schemaVersion: typeof WORLD_LOCAL_PRECIPITATION_SCHEMA_VERSION;
  readonly nodeId: string;
  readonly footprint: WorldPrecipitationFootprint & { readonly areaSquareMetres: number };
  readonly precipitationLitres: number;
  readonly intervals: readonly (WorldPrecipitationInterval & {
    /** Rate is presentation-only; exact mass remains the integer litres. */
    readonly intensityMmPerWorldHour: number;
  })[];
  readonly projectionHash: string;
}
export interface WorldLocalPrecipitationSampleInput {
  readonly projection: WorldLocalPrecipitationProjection;
  /** These independently trusted expectations identify the selected, current host receipt. */
  readonly expectedProjectionHash: string;
  readonly expectedAtlasRevision: string;
  readonly expectedCatchmentId: string;
  readonly expectedRevision: number;
  readonly expectedWorldDay: number;
  readonly expectedNodeId: string;
  readonly worldSecond: number;
  readonly xMetres: number;
  readonly zMetres: number;
}
export interface WorldLocalPrecipitationSample {
  readonly status: "local" | "outside";
  readonly phase: WorldPrecipitationPhase | "dry";
  readonly intensityMmPerWorldHour: number;
  readonly intervalId: string | null;
  readonly projectionHash: string;
}

const hash = (value: unknown) => sha256Hex(new TextEncoder().encode(JSON.stringify(value)));
const token = (value: unknown): value is string => typeof value === "string" && TOKEN.test(value);
const digest = (value: unknown): value is string => typeof value === "string" && HASH.test(value);
const amount = (value: number) => Number.isSafeInteger(value) && value >= 0;
function normalFootprint(value: WorldPrecipitationFootprint) {
  if (!value || !token(value.footprintId)) throw new Error("Invalid precipitation footprint identity");
  const coordinates = [value.minXMetres,value.minZMetres,value.maxXMetres,value.maxZMetres];
  if (!coordinates.every(n => Number.isSafeInteger(n) && Math.abs(n) <= MAX_COORDINATE_METRES)) throw new Error("Invalid precipitation footprint coordinates");
  const [minXMetres,minZMetres,maxXMetres,maxZMetres] = coordinates.map(n => n || 0) as [number,number,number,number];
  const width = maxXMetres - minXMetres, depth = maxZMetres - minZMetres;
  if (width <= 0 || depth <= 0 || width > MAX_EXTENT_METRES || depth > MAX_EXTENT_METRES) throw new Error("Invalid precipitation footprint extent");
  return Object.freeze({footprintId:value.footprintId,minXMetres,minZMetres,maxXMetres,maxZMetres,areaSquareMetres:width*depth});
}
function normalIntervals(input: readonly WorldPrecipitationInterval[], area: number, total: number, phase: WorldPrecipitationPhase | null) {
  if (!Array.isArray(input) || input.length > MAX_WORLD_PRECIPITATION_INTERVALS) throw new Error("Invalid bounded precipitation intervals");
  let mass = 0;
  const ids = new Set<string>();
  const sorted = Array.from(input, (period): WorldLocalPrecipitationProjection["intervals"][number] => {
    if (!period || !token(period.intervalId) || ids.has(period.intervalId)) throw new Error("Invalid or duplicate precipitation interval identity");
    ids.add(period.intervalId);
    const startWorldSecond = period.startWorldSecond || 0, endWorldSecond = period.endWorldSecond;
    const precipitationLitres = period.precipitationLitres;
    if (!amount(period.startWorldSecond) || !amount(endWorldSecond) || endWorldSecond > WORLD_PRECIPITATION_DAY_SECONDS || startWorldSecond >= endWorldSecond ||
        !amount(precipitationLitres) || precipitationLitres === 0) throw new Error("Invalid precipitation interval bounds or mass");
    if (period.phase !== phase || (period.phase !== "rain" && period.phase !== "snow")) throw new Error("Precipitation phase differs from settled natural epoch");
    mass += precipitationLitres;
    if (!amount(mass)) throw new Error("Precipitation interval mass overflow");
    // Dividing first avoids multiplying a safe large source mass into unsafe integer arithmetic.
    const intensityMmPerWorldHour = (precipitationLitres / area) * (3600 / (endWorldSecond - startWorldSecond));
    return Object.freeze({intervalId:period.intervalId,startWorldSecond,endWorldSecond,phase:period.phase,precipitationLitres,intensityMmPerWorldHour});
  }).sort((a,b) => a.startWorldSecond - b.startWorldSecond || (a.intervalId < b.intervalId ? -1 : 1));
  for (let i=1;i<sorted.length;i++) if (sorted[i]!.startWorldSecond < sorted[i-1]!.endWorldSecond) throw new Error("Overlapping precipitation intervals");
  if (mass !== total) throw new Error("Precipitation interval mass differs from settled natural epoch");
  return Object.freeze(sorted);
}
function committed(receipt: WorldPrecipitationCommittedEpoch) {
  if (!receipt || !token(receipt.atlasRevision) || !token(receipt.catchmentId) || !amount(receipt.worldDay) || !amount(receipt.revision) ||
      !digest(receipt.inputHash) || !digest(receipt.outputHash)) throw new Error("Invalid committed precipitation epoch");
  return {atlasRevision:receipt.atlasRevision,catchmentId:receipt.catchmentId,worldDay:receipt.worldDay||0,
    revision:receipt.revision||0,inputHash:receipt.inputHash,outputHash:receipt.outputHash};
}
function preimage(value: Omit<WorldLocalPrecipitationProjection,"projectionHash">) {
  return {schemaVersion:value.schemaVersion,...committed(value),nodeId:value.nodeId,
    footprint:{...normalFootprint(value.footprint),areaSquareMetres:value.footprint.areaSquareMetres},
    precipitationLitres:value.precipitationLitres,
    intervals:value.intervals.map(period=>({intervalId:period.intervalId,startWorldSecond:period.startWorldSecond,
      endWorldSecond:period.endWorldSecond,phase:period.phase,precipitationLitres:period.precipitationLitres,
      intensityMmPerWorldHour:period.intensityMmPerWorldHour}))};
}

/** Re-derive a natural receipt, bind BOTH independent host hashes, then validate
 * a finite schedule covering exact settled node precipitation. No new water or
 * time authority, no climate/forecast generation, no clock or storage access. */
export async function prepareWorldLocalPrecipitation(input: WorldLocalPrecipitationInput): Promise<WorldLocalPrecipitationProjection> {
  const expected = committed(input?.expectedCommitted);
  if (!token(input.nodeId)) throw new Error("Invalid precipitation node identity");
  const result = await advanceWorldNaturalEpoch(input.naturalEpoch);
  if (result.inputHash !== expected.inputHash || result.outputHash !== expected.outputHash ||
      result.snapshot.atlasRevision !== expected.atlasRevision || result.snapshot.catchmentId !== expected.catchmentId ||
      result.snapshot.revision !== expected.revision || result.toWorldDay !== expected.worldDay) throw new Error("Natural epoch differs from committed precipitation evidence");
  const weather = result.weather.find(record => record.nodeId === input.nodeId);
  if (!weather) throw new Error("Unknown precipitation node in settled epoch");
  const phase = weather.liquidRainLitres ? "rain" : weather.snowfallLitres ? "snow" : null;
  const footprint = normalFootprint(input.footprint);
  const intervals = normalIntervals(input.intervals,footprint.areaSquareMetres,weather.precipitationLitres,phase);
  const payload = Object.freeze({schemaVersion:WORLD_LOCAL_PRECIPITATION_SCHEMA_VERSION,...expected,nodeId:input.nodeId,
    footprint,precipitationLitres:weather.precipitationLitres,intervals});
  return Object.freeze({...payload,projectionHash:await hash(preimage(payload))});
}

/** Select an already committed, locally resident presentation interval. Stale,
 * foreign or changed claims reject; outside known footprint is explicitly silent. */
export async function sampleWorldLocalPrecipitation(input: WorldLocalPrecipitationSampleInput): Promise<WorldLocalPrecipitationSample> {
  const p = input?.projection;
  if (!p || p.schemaVersion !== WORLD_LOCAL_PRECIPITATION_SCHEMA_VERSION || !token(p.nodeId) ||
      !digest(input.expectedProjectionHash) || p.projectionHash !== input.expectedProjectionHash ||
      p.atlasRevision !== input.expectedAtlasRevision || p.catchmentId !== input.expectedCatchmentId ||
      p.worldDay !== input.expectedWorldDay || p.revision !== input.expectedRevision || p.nodeId !== input.expectedNodeId ||
      !Array.isArray(p.intervals) || p.intervals.length > MAX_WORLD_PRECIPITATION_INTERVALS ||
      !amount(p.precipitationLitres)) throw new Error("Stale, foreign or invalid local precipitation projection");
  if (!amount(input.worldSecond) || input.worldSecond >= WORLD_PRECIPITATION_DAY_SECONDS) throw new Error("Invalid local precipitation time");
  if (![input.xMetres,input.zMetres].every(Number.isFinite)) throw new Error("Invalid local precipitation position");
  // Re-check normalized geometry and bounded interval structure even after serialization.
  const footprint = normalFootprint(p.footprint);
  const phase = p.intervals[0]?.phase ?? null;
  const normalized = normalIntervals(p.intervals,footprint.areaSquareMetres,p.precipitationLitres,phase);
  if (p.footprint.areaSquareMetres !== footprint.areaSquareMetres ||
      p.intervals.some((period,i)=>period.intensityMmPerWorldHour!==normalized[i]?.intensityMmPerWorldHour || period.intervalId!==normalized[i]?.intervalId) ||
      await hash(preimage(p)) !== input.expectedProjectionHash) throw new Error("Local precipitation projection hash mismatch");
  const inFootprint = input.xMetres >= footprint.minXMetres && input.xMetres < footprint.maxXMetres &&
    input.zMetres >= footprint.minZMetres && input.zMetres < footprint.maxZMetres;
  const period = inFootprint ? normalized.find(interval=>input.worldSecond>=interval.startWorldSecond && input.worldSecond<interval.endWorldSecond) : undefined;
  return Object.freeze({status:inFootprint?"local":"outside",phase:period?.phase??"dry",intensityMmPerWorldHour:period?.intensityMmPerWorldHour??0,
    intervalId:period?.intervalId??null,projectionHash:input.expectedProjectionHash});
}
