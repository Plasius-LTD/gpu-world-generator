import { sha256Hex } from "./world-atlas-codec";
import {
  ORIGIN_SHARD_ATLAS_SPEC, WORLD_ATLAS_COUNTS, WORLD_BIOME_IDS,
  type WorldAtlasAssetReferenceV1, type WorldAtlasDiagnostics, type WorldAtlasManifestV1, type WorldTileKey,
} from "./world-atlas-contracts";
import { bakeWorldSubterraneanIndexV2, MAX_WORLD_SUBTERRANEAN_CELLS,
  type WorldSubterraneanBakeInputV2, type WorldSubterraneanIndexV2, type WorldSubterraneanNodeV2, type WorldSubterraneanEdgeV2 } from "./world-subterranean";
import { bakeWorldRegionalCivilIndexV2, MAX_WORLD_REGIONAL_CELLS,
  type WorldRegionalCivilBakeInputV2, type WorldRegionalCivilIndexV2, type WorldRegionalSettlementV2, type WorldRegionalRoadSegmentV2 } from "./world-regional-civil";
import { advanceWorldNaturalEpoch, MAX_WORLD_CATCHMENT_NODES,
  type WorldNaturalEpochInputV2, type WorldNaturalEpochResultV2 } from "./world-natural-epoch";

export const WORLD_LAYER_MANIFEST_SCHEMA_VERSION = 2 as const;
export const WORLD_ATLAS_LAYER_ORDER_VERSION = 1 as const;
export const WORLD_ATLAS_CUMULATIVE_LAYER_ORDER = Object.freeze([
  "geology", "subterranean", "hydrology", "settlement-foundations", "routes-and-surfaces",
  "canonical-structures", "ruin-wear-natural-deltas", "ordered-edits",
] as const);
export const MAX_WORLD_LAYER_CATCHMENTS = 16 as const;
export const MAX_WORLD_LAYER_DESCRIPTORS = 1024 as const;
const MAX_BASE_INDEX_BYTES = 8 * 1024 * 1024;
const TOKEN = /^[a-z0-9][a-z0-9._-]{0,127}$/u;
const SHA = /^[a-f0-9]{64}$/u;
const textEncoder = new TextEncoder();
const compare = (a:string,b:string):number => a<b?-1:a>b?1:0;

/** Complete v1 manifest evidence; each immutable tile body remains caller-owned. */
export interface WorldLayerBaseEvidenceV2 {
  readonly manifest: WorldAtlasManifestV1;
  readonly diagnostics: WorldAtlasDiagnostics;
  readonly overviewBytes: Uint8Array;
  readonly tileIndexBytes: Uint8Array;
}
export interface WorldLayerReceiptEvidenceV2 {
  readonly expectedCatchmentId: string;
  readonly expectedInputHash: string;
  readonly input: WorldNaturalEpochInputV2;
  readonly result: WorldNaturalEpochResultV2;
}
export interface WorldLayerCompositionInputV2 {
  readonly schemaVersion: typeof WORLD_LAYER_MANIFEST_SCHEMA_VERSION;
  readonly worldId: "origin-shard";
  readonly atlasRevision: string;
  readonly generatorVersion: string;
  /** All expected values are pins from the trusted host, not self-declared proof. */
  readonly expectedBaseAtlasChecksum: string;
  readonly expectedGeologyHash: string;
  readonly expectedGeologySeed: number;
  readonly expectedTerrainHash: string;
  readonly expectedSubterraneanInputHash: string;
  readonly expectedRegionalInputHash: string;
  readonly expectedWorldDay: number;
  readonly base: WorldLayerBaseEvidenceV2;
  readonly subterranean: { readonly input: WorldSubterraneanBakeInputV2; readonly result: WorldSubterraneanIndexV2 };
  readonly regional: { readonly input: WorldRegionalCivilBakeInputV2; readonly result: WorldRegionalCivilIndexV2 };
  readonly natural: readonly WorldLayerReceiptEvidenceV2[];
}
export interface WorldLayerNaturalReferenceV2 {
  readonly catchmentId: string;
  readonly revision: number;
  readonly worldDay: number;
  readonly inputHash: string;
  readonly outputHash: string;
  /** Pins the full receipt as well as its independently derived snapshot hash. */
  readonly receiptHash: string;
}
/** Deliberately non-publishable partial composition, not a complete atlas-v2 manifest. */
export interface WorldAtlasLayerManifestV2 {
  readonly schemaVersion: typeof WORLD_LAYER_MANIFEST_SCHEMA_VERSION;
  readonly qualification: "bounded-layer-slice";
  readonly worldId: "origin-shard";
  readonly atlasRevision: string;
  readonly generatorVersion: string;
  readonly spec: typeof ORIGIN_SHARD_ATLAS_SPEC;
  readonly layerOrderVersion: typeof WORLD_ATLAS_LAYER_ORDER_VERSION;
  readonly layerOrder: typeof WORLD_ATLAS_CUMULATIVE_LAYER_ORDER;
  readonly base: {
    readonly atlasRevision: string;
    readonly generatorVersion: string;
    readonly seed: number;
    readonly atlasChecksum: string;
    readonly overview: WorldAtlasAssetReferenceV1;
    readonly tileIndex: WorldAtlasAssetReferenceV1;
  };
  readonly subterranean: { readonly geologyHash: string; readonly geologySeed: number; readonly inputHash: string; readonly contentHash: string };
  readonly regional: { readonly terrainHash: string; readonly inputHash: string; readonly contentHash: string };
  readonly worldDay: number;
  readonly natural: readonly WorldLayerNaturalReferenceV2[];
  readonly missing: readonly ["complete-global-v2-bake","material-profile-index","structure-kit-index","physical-materialization","global-natural-reconciliation"];
  readonly contentHash: string;
}
export interface WorldAtlasLayerBundleV2 {
  readonly manifest: WorldAtlasLayerManifestV2;
  readonly subterranean: WorldSubterraneanIndexV2;
  readonly regional: WorldRegionalCivilIndexV2;
  readonly natural: readonly WorldNaturalEpochResultV2[];
}
export interface WorldAtlasLayerSelectionInputV2 {
  readonly bundle: WorldAtlasLayerBundleV2;
  /** Must come from the accepted immutable host manifest, never from arbitrary client data. */
  readonly expectedManifestHash: string;
  readonly expectedAtlasRevision: string;
  readonly tile: WorldTileKey;
  readonly slabY: number;
  readonly maxDescriptorCount: number;
}
export interface WorldAtlasLayerSelectionV2 {
  readonly schemaVersion: typeof WORLD_LAYER_MANIFEST_SCHEMA_VERSION;
  readonly manifestHash: string;
  readonly atlasRevision: string;
  readonly tile: WorldTileKey;
  readonly slabY: number;
  readonly subterranean: {
    readonly ownedNodes: readonly WorldSubterraneanNodeV2[];
    readonly referencedNodes: readonly WorldSubterraneanNodeV2[];
    readonly intersectingEdges: readonly WorldSubterraneanEdgeV2[];
  };
  /** Surface planning descriptors; no claim of intersecting the requested vertical slab. */
  readonly civilSurface: {
    readonly ownedSettlements: readonly WorldRegionalSettlementV2[];
    readonly intersectingSegments: readonly WorldRegionalRoadSegmentV2[];
    readonly routeIds: readonly string[];
  };
  /** Natural receipts are unlocated catchment metadata, not spatially materialized. */
  readonly naturalReferences: readonly WorldLayerNaturalReferenceV2[];
  readonly descriptorCount: number;
  readonly selectionHash: string;
}

function integer(value:number,min:number,max:number,name:string):number {
  if(!Number.isSafeInteger(value)||value<min||value>max) throw new Error(`Invalid ${name}`);
  return value===0?0:value;
}
function token(value:string,name:string,pattern:RegExp=TOKEN):string {
  if(typeof value!=="string"||!pattern.test(value)) throw new Error(`Invalid ${name}`);
  return value;
}
function finite(value:unknown,min:number,max:number,name:string):number {
  if(typeof value!=="number"||!Number.isFinite(value)||value<min||value>max) throw new Error(`Invalid ${name}`);
  return value;
}
function record(value:unknown):Record<string,unknown> {
  if(typeof value!=="object"||value===null||Array.isArray(value)) throw new Error("Invalid index record");
  return value as Record<string,unknown>;
}
function sameTile(a:WorldTileKey,b:WorldTileKey):boolean {return a.tx===b.tx&&a.tz===b.tz;}
function validTile(tile:WorldTileKey):WorldTileKey {
  return Object.freeze({tx:integer(tile.tx,0,WORLD_ATLAS_COUNTS.tilesX-1,"tile x"),tz:integer(tile.tz,0,WORLD_ATLAS_COUNTS.tilesZ-1,"tile z")});
}
async function digest(value:unknown):Promise<string> {return sha256Hex(textEncoder.encode(JSON.stringify(value)));}
function boundedBytes(bytes:Uint8Array,expected:number):Uint8Array {
  if(!(bytes instanceof Uint8Array)||bytes.byteLength!==expected||bytes.byteLength===0||bytes.byteLength>MAX_BASE_INDEX_BYTES) {
    throw new Error("Invalid base index byte length");
  }
  return new Uint8Array(bytes);
}
function ref(value:WorldAtlasAssetReferenceV1,revision:string,name:string):WorldAtlasAssetReferenceV1 {
  const contentHash=token(value.contentHash,"base asset hash",SHA);
  const path=`worlds/origin-shard/${revision}/${name}.${contentHash}.v1.json`;
  if(value.path!==path||value.contentType!=="application/json") throw new Error("Invalid base asset path or type");
  return Object.freeze({path,contentHash,byteLength:integer(value.byteLength,1,MAX_BASE_INDEX_BYTES,"base asset size"),contentType:value.contentType});
}
function parseIndex(bytes:Uint8Array):readonly unknown[] {
  const data:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(!Array.isArray(data)||data.length!==WORLD_ATLAS_COUNTS.tileCount) throw new Error("Incomplete base index");
  return data;
}
function checkKey(value:unknown,index:number):void {
  const key=record(value);
  if(key.tx!==index%WORLD_ATLAS_COUNTS.tilesX||key.tz!==Math.floor(index/WORLD_ATLAS_COUNTS.tilesX)) {
    throw new Error("Invalid base tile ordering");
  }
}
async function verifyBase(evidence:WorldLayerBaseEvidenceV2,expectedChecksum:string):Promise<WorldAtlasLayerManifestV2["base"]> {
  const m=evidence.manifest;
  if(m.schemaVersion!==1||m.worldId!=="origin-shard"||m.tileCount!==WORLD_ATLAS_COUNTS.tileCount) throw new Error("Unsupported base atlas identity");
  const atlasRevision=token(m.atlasRevision,"base atlas revision");
  const generatorVersion=token(m.generatorVersion,"base generator version");
  const seed=integer(m.seed,0,0xffffffff,"base seed");
  for(const [name,value] of Object.entries(ORIGIN_SHARD_ATLAS_SPEC)) {
    if(m.spec[name as keyof typeof m.spec]!==value) throw new Error("Invalid base atlas topology");
  }
  const atlasChecksum=token(m.atlasChecksum,"base atlas checksum",SHA);
  if(atlasChecksum!==expectedChecksum) throw new Error("Base atlas checksum pin mismatch");
  const overview=ref(m.overview,atlasRevision,"overview");
  const tileIndex=ref(m.tileIndex,atlasRevision,"tile-index");
  const overviewBytes=boundedBytes(evidence.overviewBytes,overview.byteLength);
  const tileIndexBytes=boundedBytes(evidence.tileIndexBytes,tileIndex.byteLength);
  const d=evidence.diagnostics;
  const diagnostics={
    oceanCoverage:finite(d.oceanCoverage,0,1,"ocean coverage"),mountainCoverage:finite(d.mountainCoverage,0,1,"mountain coverage"),
    riverZoneCount:integer(d.riverZoneCount,0,WORLD_ATLAS_COUNTS.zoneCount,"river count"),
    lakeZoneCount:integer(d.lakeZoneCount,0,WORLD_ATLAS_COUNTS.zoneCount,"lake count"),
    flowCycleCount:integer(d.flowCycleCount,0,WORLD_ATLAS_COUNTS.zoneCount,"flow cycles"),
    invalidDrainageTerminationCount:integer(d.invalidDrainageTerminationCount,0,WORLD_ATLAS_COUNTS.zoneCount,"drainage termination"),
  };
  const checks=await Promise.all([sha256Hex(overviewBytes),sha256Hex(tileIndexBytes),digest({
    schemaVersion:1,worldId:"origin-shard",atlasRevision,generatorVersion,seed,spec:ORIGIN_SHARD_ATLAS_SPEC,diagnostics,
    overviewHash:overview.contentHash,tileIndexHash:tileIndex.contentHash,
  })]);
  if(checks[0]!==overview.contentHash||checks[1]!==tileIndex.contentHash||checks[2]!==atlasChecksum) throw new Error("Base content checksum mismatch");
  parseIndex(overviewBytes).forEach((value,index)=>{
    const v=record(value);checkKey(v.key,index);
    finite(v.meanElevationM,ORIGIN_SHARD_ATLAS_SPEC.minYM,ORIGIN_SHARD_ATLAS_SPEC.maxYM,"mean elevation");
    finite(v.meanTemperatureC,-273.15,1000,"mean temperature");
    finite(v.meanPrecipitationMm,0,1_000_000,"mean precipitation");
    finite(v.oceanFraction,0,1,"ocean fraction");finite(v.mountainFraction,0,1,"mountain fraction");
    if(typeof v.riverZoneCount!=="number") throw new Error("Invalid river zone count");
    integer(v.riverZoneCount,0,WORLD_ATLAS_COUNTS.zonesPerTileAxis**2,"river zone count");
    if(typeof v.dominantBiome!=="string"||!WORLD_BIOME_IDS.some(id=>id===v.dominantBiome)) throw new Error("Invalid overview biome");
  });
  parseIndex(tileIndexBytes).forEach((value,index)=>{
    const v=record(value);checkKey(v.key,index);
    if(typeof v.contentHash!=="string"||typeof v.byteLength!=="number") throw new Error("Invalid base tile reference");
    const hash=token(v.contentHash,"tile hash",SHA);
    integer(v.byteLength,1,MAX_BASE_INDEX_BYTES,"tile size");
    const path=`worlds/origin-shard/${atlasRevision}/tiles/${index%WORLD_ATLAS_COUNTS.tilesX}-${Math.floor(index/WORLD_ATLAS_COUNTS.tilesX)}.${hash}.pwat`;
    if(v.path!==path) throw new Error("Invalid base tile asset path");
  });
  return Object.freeze({atlasRevision,generatorVersion,seed,atlasChecksum,overview,tileIndex});
}
function layerIdentity(value:{schemaVersion:number;worldId:string;atlasRevision:string;generatorVersion:string},revision:string,generator:string):void {
  if(value.schemaVersion!==2||value.worldId!=="origin-shard"||value.atlasRevision!==revision||value.generatorVersion!==generator) {
    throw new Error("Layer identity mismatch");
  }
}
function boundCave(value:WorldSubterraneanIndexV2):void {
  if(!Array.isArray(value.nodes)||value.nodes.length>MAX_WORLD_SUBTERRANEAN_CELLS||
     !Array.isArray(value.edges)||value.edges.length>MAX_WORLD_SUBTERRANEAN_CELLS*3||
     !Array.isArray(value.components)||value.components.length>MAX_WORLD_SUBTERRANEAN_CELLS||
     !Array.isArray(value.tiles)||value.tiles.length>WORLD_ATLAS_COUNTS.tileCount) throw new Error("Invalid cave result bounds");
}
function boundRegional(value:WorldRegionalCivilIndexV2):void {
  if(!Array.isArray(value.settlements)||value.settlements.length>110||
     !Array.isArray(value.routes)||value.routes.length>110||
     !Array.isArray(value.segments)||value.segments.length>MAX_WORLD_REGIONAL_CELLS*2||
     !Array.isArray(value.profiles)||value.profiles.length!==11||
     !Array.isArray(value.coreRegions)||value.coreRegions.length!==11||
     !Array.isArray(value.tiles)||value.tiles.length>WORLD_ATLAS_COUNTS.tileCount) throw new Error("Invalid regional result bounds");
}
function boundNatural(value:WorldNaturalEpochResultV2):void {
  if(!Array.isArray(value.snapshot.nodes)||value.snapshot.nodes.length>MAX_WORLD_CATCHMENT_NODES||
     !Array.isArray(value.transfers)||value.transfers.length>MAX_WORLD_CATCHMENT_NODES||
     !Array.isArray(value.pools)||value.pools.length>MAX_WORLD_CATCHMENT_NODES||
     !Array.isArray(value.weather)||value.weather.length>MAX_WORLD_CATCHMENT_NODES) throw new Error("Invalid natural receipt bounds");
}
async function compareReplay(actual:unknown,expected:unknown,name:string):Promise<void> {
  if(await digest(actual)!==await digest(expected)) throw new Error(`${name} replay mismatch`);
}

/** Rebuild all supplied layer results from bounded authored source and verify exact
 * receipts before composing an immutable partial manifest. Does not publish. */
export async function composeWorldAtlasLayerManifestV2(input:WorldLayerCompositionInputV2):Promise<WorldAtlasLayerBundleV2> {
  if(input.schemaVersion!==2||input.worldId!=="origin-shard") throw new Error("Unsupported layer manifest identity");
  const atlasRevision=token(input.atlasRevision,"target atlas revision");
  const generatorVersion=token(input.generatorVersion,"target generator version");
  const expectedBaseAtlasChecksum=token(input.expectedBaseAtlasChecksum,"base checksum pin",SHA);
  const expectedGeologyHash=token(input.expectedGeologyHash,"geology pin",SHA);
  const expectedGeologySeed=integer(input.expectedGeologySeed,0,0xffffffff,"geology seed pin");
  const expectedTerrainHash=token(input.expectedTerrainHash,"terrain pin",SHA);
  const expectedSubterraneanInputHash=token(input.expectedSubterraneanInputHash,"subterranean input pin",SHA);
  const expectedRegionalInputHash=token(input.expectedRegionalInputHash,"regional input pin",SHA);
  const worldDay=integer(input.expectedWorldDay,1,Number.MAX_SAFE_INTEGER,"world day pin");
  if(atlasRevision===input.base.manifest.atlasRevision) throw new Error("Target revision must differ from v1");
  const c=input.subterranean,r=input.regional;
  layerIdentity(c.input,atlasRevision,generatorVersion);layerIdentity(c.result,atlasRevision,generatorVersion);
  layerIdentity(r.input,atlasRevision,generatorVersion);layerIdentity(r.result,atlasRevision,generatorVersion);
  if(c.input.geologyHash!==expectedGeologyHash||c.input.geologySeed!==expectedGeologySeed||r.input.terrainHash!==expectedTerrainHash) {
    throw new Error("Layer source pin mismatch");
  }
  boundCave(c.result);boundRegional(r.result);
  if(!Array.isArray(input.natural)||input.natural.length<1||input.natural.length>MAX_WORLD_LAYER_CATCHMENTS) throw new Error("Invalid natural catchment count");
  const naturalEvidence=input.natural.map(entry=>{
    const catchmentId=token(entry.expectedCatchmentId,"catchment pin");
    const inputHash=token(entry.expectedInputHash,"natural input pin",SHA);
    boundNatural(entry.result);
    if(entry.input.snapshot.atlasRevision!==atlasRevision||entry.input.snapshot.worldId!=="origin-shard"||
       entry.input.snapshot.catchmentId!==catchmentId||entry.input.toWorldDay!==worldDay||
       entry.result.snapshot.atlasRevision!==atlasRevision||entry.result.snapshot.catchmentId!==catchmentId||
       entry.result.toWorldDay!==worldDay||entry.result.inputHash!==inputHash) throw new Error("Natural source pin mismatch");
    return {catchmentId,inputHash,input:entry.input,result:entry.result};
  }).sort((a,b)=>compare(a.catchmentId,b.catchmentId));
  if(new Set(naturalEvidence.map(e=>e.catchmentId)).size!==naturalEvidence.length) throw new Error("Duplicate natural catchment");
  const [base,subterranean,regional,natural]=await Promise.all([
    verifyBase(input.base,expectedBaseAtlasChecksum),bakeWorldSubterraneanIndexV2(c.input),bakeWorldRegionalCivilIndexV2(r.input),
    Promise.all(naturalEvidence.map(async entry=>{
      const receipt=await advanceWorldNaturalEpoch(entry.input);
      if(receipt.inputHash!==entry.inputHash) throw new Error("Natural input replay pin mismatch");
      await compareReplay(receipt,entry.result,"Natural");
      return receipt;
    })),
  ]);
  if(subterranean.inputHash!==expectedSubterraneanInputHash||regional.inputHash!==expectedRegionalInputHash) throw new Error("Layer input replay pin mismatch");
  await Promise.all([compareReplay(subterranean,c.result,"Subterranean"),compareReplay(regional,r.result,"Regional")]);
  const naturalReferences=await Promise.all(natural.map(async receipt=>Object.freeze({
    catchmentId:receipt.snapshot.catchmentId,revision:receipt.snapshot.revision,worldDay:receipt.snapshot.worldDay,
    inputHash:receipt.inputHash,outputHash:receipt.outputHash,receiptHash:await digest(receipt),
  })));
  const payload={
    schemaVersion:WORLD_LAYER_MANIFEST_SCHEMA_VERSION,qualification:"bounded-layer-slice" as const,worldId:"origin-shard" as const,
    atlasRevision,generatorVersion,spec:ORIGIN_SHARD_ATLAS_SPEC,layerOrderVersion:WORLD_ATLAS_LAYER_ORDER_VERSION,
    layerOrder:WORLD_ATLAS_CUMULATIVE_LAYER_ORDER,base,
    subterranean:Object.freeze({geologyHash:subterranean.geologyHash,geologySeed:subterranean.geologySeed,inputHash:subterranean.inputHash,contentHash:subterranean.contentHash}),
    regional:Object.freeze({terrainHash:regional.terrainHash,inputHash:regional.inputHash,contentHash:regional.contentHash}),
    worldDay,natural:Object.freeze(naturalReferences),
    missing:Object.freeze(["complete-global-v2-bake","material-profile-index","structure-kit-index","physical-materialization","global-natural-reconciliation"] as const),
  };
  const manifest=Object.freeze({...payload,contentHash:await digest(payload)});
  return Object.freeze({manifest,subterranean,regional,natural:Object.freeze(natural)});
}

async function verifyBundle(bundle:WorldAtlasLayerBundleV2,expectedHash:string,expectedRevision:string):Promise<void> {
  const {manifest:m,subterranean:c,regional:r,natural}=bundle;
  const {contentHash,...payload}=m;
  if(m.schemaVersion!==2||m.qualification!=="bounded-layer-slice"||m.worldId!=="origin-shard"||m.atlasRevision!==expectedRevision||
     contentHash!==expectedHash||m.layerOrderVersion!==WORLD_ATLAS_LAYER_ORDER_VERSION||
     JSON.stringify(m.layerOrder)!==JSON.stringify(WORLD_ATLAS_CUMULATIVE_LAYER_ORDER)) throw new Error("Layer manifest pin mismatch");
  boundCave(c);boundRegional(r);
  layerIdentity(c,m.atlasRevision,m.generatorVersion);layerIdentity(r,m.atlasRevision,m.generatorVersion);
  if(!Array.isArray(natural)||natural.length!==m.natural.length||natural.length>MAX_WORLD_LAYER_CATCHMENTS) throw new Error("Natural bundle count mismatch");
  const {contentHash:cHash,...cPayload}=c;
  const {contentHash:rHash,...rPayload}=r;
  const hashes=await Promise.all([digest(payload),digest(cPayload),digest(rPayload)]);
  if(hashes[0]!==contentHash||hashes[1]!==cHash||hashes[2]!==rHash||cHash!==m.subterranean.contentHash||rHash!==m.regional.contentHash) {
    throw new Error("Layer bundle checksum mismatch");
  }
  for(let i=0;i<natural.length;i++){
    const receipt=natural[i]!,reference=m.natural[i]!;
    boundNatural(receipt);
    if(receipt.snapshot.atlasRevision!==m.atlasRevision||receipt.snapshot.catchmentId!==reference.catchmentId||
       receipt.snapshot.revision!==reference.revision||receipt.snapshot.worldDay!==m.worldDay||
       receipt.inputHash!==reference.inputHash||receipt.outputHash!==reference.outputHash||
       await digest(receipt)!==reference.receiptHash) throw new Error("Natural bundle checksum mismatch");
  }
}

/** Select bounded descriptors for an exact destination tile and cave slab. All
 * checksums are verified against an externally trusted immutable manifest pin.
 * This is not geometry, collision, physical materialization or a full v2 scene. */
export async function selectWorldAtlasLayerDescriptorsV2(input:WorldAtlasLayerSelectionInputV2):Promise<WorldAtlasLayerSelectionV2> {
  const manifestHash=token(input.expectedManifestHash,"manifest pin",SHA);
  const atlasRevision=token(input.expectedAtlasRevision,"atlas pin");
  const tile=validTile(input.tile);
  const slabY=integer(input.slabY,ORIGIN_SHARD_ATLAS_SPEC.minYM/ORIGIN_SHARD_ATLAS_SPEC.slabHeightM,
    ORIGIN_SHARD_ATLAS_SPEC.maxYM/ORIGIN_SHARD_ATLAS_SPEC.slabHeightM-1,"slab y");
  const max=integer(input.maxDescriptorCount,1,MAX_WORLD_LAYER_DESCRIPTORS,"descriptor budget");
  // A copied bundle avoids returning mutable aliases after asynchronous validation.
  // Only already bounded top-level result arrays are admitted to the copy.
  boundCave(input.bundle.subterranean);boundRegional(input.bundle.regional);
  if(!Array.isArray(input.bundle.natural)||input.bundle.natural.length>MAX_WORLD_LAYER_CATCHMENTS) throw new Error("Natural bundle count mismatch");
  input.bundle.natural.forEach(boundNatural);
  const bundle=structuredClone(input.bundle);
  await verifyBundle(bundle,manifestHash,atlasRevision);
  const c=bundle.subterranean,r=bundle.regional;
  const ownedNodes=c.nodes.filter(n=>sameTile(n.owner.zone.tile,tile)&&n.slabY===slabY);
  const selectedIds=new Set(ownedNodes.map(n=>n.id));
  const intersectingEdges=c.edges.filter(e=>selectedIds.has(e.fromNodeId)||selectedIds.has(e.toNodeId));
  const referencedIds=new Set(intersectingEdges.flatMap(e=>[e.fromNodeId,e.toNodeId]).filter(id=>!selectedIds.has(id)));
  const referencedNodes=c.nodes.filter(n=>referencedIds.has(n.id));
  const tileIndex=r.tiles.find(t=>sameTile(t.tile,tile));
  const civilSegmentIds=new Set([...(tileIndex?.ownedSegmentIds??[]),...(tileIndex?.crossTileSegmentIds??[])]);
  const ownedSettlements=r.settlements.filter(s=>sameTile(s.owner.tile,tile));
  const intersectingSegments=r.segments.filter(s=>civilSegmentIds.has(s.id));
  const routeIds=r.routes.filter(route=>route.segmentIds.some(id=>civilSegmentIds.has(id))).map(route=>route.id);
  const descriptorCount=ownedNodes.length+intersectingEdges.length+referencedNodes.length+ownedSettlements.length+intersectingSegments.length+routeIds.length+bundle.manifest.natural.length;
  if(descriptorCount>max) throw new Error("Layer descriptor budget exceeded");
  const payload={schemaVersion:WORLD_LAYER_MANIFEST_SCHEMA_VERSION,manifestHash,atlasRevision,tile,slabY,
    subterranean:{ownedNodes,referencedNodes,intersectingEdges},
    civilSurface:{ownedSettlements,intersectingSegments,routeIds},naturalReferences:bundle.manifest.natural,descriptorCount};
  const result={...payload,selectionHash:await digest(payload)};
  return deepFreeze(result);
}
function deepFreeze<T>(value:T):T {
  if(value&&typeof value==="object"){
    for(const item of Object.values(value)) deepFreeze(item);
    Object.freeze(value);
  }
  return value;
}
