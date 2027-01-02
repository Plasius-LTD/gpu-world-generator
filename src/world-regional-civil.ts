import { sha256Hex } from "./world-atlas-codec";
import { ORIGIN_SHARD_ATLAS_SPEC, WORLD_WATER_KINDS, worldPositionToWorldAddress, type WorldTileKey, type WorldWaterKind, type WorldZoneAddress } from "./world-atlas-contracts";

export const WORLD_REGIONAL_CIVIL_SCHEMA_VERSION = 2 as const;
export const WORLD_CULTURE_PROFILE_SCHEMA_VERSION = 1 as const;
export const WORLD_CULTURE_IDS = Object.freeze([
  "elf", "dwarf", "gnome", "goblin", "merfolk", "valkyrie", "orc", "ogre", "demon", "skeleton", "human",
] as const);
export type WorldCultureId = typeof WORLD_CULTURE_IDS[number];
export const MAX_WORLD_REGIONAL_CELLS = 4_096 as const;
const MAX_SETTLEMENTS_PER_CULTURE = 10;
const TOKEN = /^[a-z0-9][a-z0-9._-]{0,95}$/u;
const SHA = /^[a-f0-9]{64}$/u;
const { widthM, heightM, zoneSizeM } = ORIGIN_SHARD_ATLAS_SPEC;
const X = widthM / zoneSizeM;
const Z = heightM / zoneSizeM;
const compare = (a: string,b: string): number => a < b ? -1 : a > b ? 1 : 0;

export interface WorldRegionalCellAddressV2 { readonly x: number; readonly z: number }
export interface WorldRegionalAffinityV2 {
  readonly mountain: number;
  readonly gentleness: number;
  readonly climate: number;
  readonly fertility: number;
  readonly water: number;
  readonly cave: number;
  readonly trade: number;
  readonly resource: number;
}
export interface WorldCultureProfileV1 {
  readonly schemaVersion: typeof WORLD_CULTURE_PROFILE_SCHEMA_VERSION;
  readonly id: WorldCultureId;
  readonly compatibleFrontierCultures: readonly WorldCultureId[];
  /** Authored relative weights, not universal cultural assumptions. */
  readonly affinityWeights: WorldRegionalAffinityV2;
  readonly minimumSuitabilityPermille: number;
  readonly settlementQuota: number;
  /** Upper bound <=100 per mille, using whole-settlement floor. */
  readonly maximumDiasporaPermille: number;
  readonly layoutProfileId: string;
  readonly orientationProfileId: string;
  readonly defenceProfileId: string;
  readonly styleProfileIds: readonly string[];
  readonly structureKitIds: readonly string[];
  readonly materialProfileIds: readonly number[];
}
export type WorldRegionalRoadAccessV2 = "none" | "land" | "bridge" | "pontoon";
export interface WorldRegionalTerrainCellV2 {
  readonly address: WorldRegionalCellAddressV2;
  readonly coreCultureId: WorldCultureId | null;
  /** Normalized integral evidence supplied by an upstream terrain/civil bake. */
  readonly affinities: WorldRegionalAffinityV2;
  readonly waterKind: WorldWaterKind;
  readonly settlementAllowed: boolean;
  /** Bridge/pontoon is an explicitly eligible crossing, not a constructed asset. */
  readonly roadAccess: WorldRegionalRoadAccessV2;
  readonly roadNetworkId: string | null;
}
export interface WorldRegionalCivilBakeInputV2 {
  readonly schemaVersion: typeof WORLD_REGIONAL_CIVIL_SCHEMA_VERSION;
  readonly worldId: "origin-shard";
  readonly atlasRevision: string;
  readonly generatorVersion: string;
  readonly terrainHash: string;
  readonly profiles: readonly WorldCultureProfileV1[];
  readonly cells: readonly WorldRegionalTerrainCellV2[];
}
export interface WorldRegionalSettlementV2 {
  readonly id: string;
  readonly cultureId: WorldCultureId;
  readonly profileHash: string;
  readonly address: WorldRegionalCellAddressV2;
  readonly owner: WorldZoneAddress;
  readonly locality: "core" | "frontier" | "diaspora";
  readonly suitabilityPermille: number;
  readonly roadNetworkId: string;
  readonly aquaticAccess: boolean;
  readonly layoutProfileId: string;
  readonly orientationProfileId: string;
  readonly defenceProfileId: string;
}
export interface WorldRegionalRoadSegmentV2 {
  readonly id: string;
  readonly fromCellId: string;
  readonly toCellId: string;
  readonly ownerTile: WorldTileKey;
  readonly crossesWrappedSeam: boolean;
  readonly fromRoadAccess: Exclude<WorldRegionalRoadAccessV2,"none">;
  readonly toRoadAccess: Exclude<WorldRegionalRoadAccessV2,"none">;
}
export interface WorldRegionalRoadV2 {
  readonly id: string;
  readonly networkId: string;
  readonly fromSettlementId: string;
  readonly toSettlementId: string;
  readonly cellIds: readonly string[];
  readonly segmentIds: readonly string[];
}
export interface WorldCulturePlacementMetricV2 {
  readonly cultureId: WorldCultureId;
  readonly core: number;
  readonly frontier: number;
  readonly diaspora: number;
  readonly total: number;
}
export interface WorldRegionalTileIndexV2 {
  readonly tile: WorldTileKey;
  readonly ownedSettlementIds: readonly string[];
  readonly ownedSegmentIds: readonly string[];
  readonly crossTileSegmentIds: readonly string[];
}
export interface WorldRegionalCivilIndexV2 {
  readonly schemaVersion: typeof WORLD_REGIONAL_CIVIL_SCHEMA_VERSION;
  readonly worldId: "origin-shard";
  readonly atlasRevision: string;
  readonly generatorVersion: string;
  readonly terrainHash: string;
  readonly inputHash: string;
  readonly contentHash: string;
  readonly profiles: readonly { readonly profile: WorldCultureProfileV1; readonly contentHash: string }[];
  readonly coreRegions: readonly { readonly cultureId: WorldCultureId; readonly cellIds: readonly string[] }[];
  readonly settlements: readonly WorldRegionalSettlementV2[];
  readonly routes: readonly WorldRegionalRoadV2[];
  readonly segments: readonly WorldRegionalRoadSegmentV2[];
  readonly tiles: readonly WorldRegionalTileIndexV2[];
  readonly placement: readonly WorldCulturePlacementMetricV2[];
  readonly regionalPlacementPermille: number;
}
function integer(v:number,min:number,max:number,name:string):number {
  if (!Number.isSafeInteger(v)||v<min||v>max) throw new Error(`Invalid ${name}`);
  return v===0?0:v;
}
function token(v:string,name:string,pattern:RegExp=TOKEN):string {
  if(typeof v!=="string"||!pattern.test(v)) throw new Error(`Invalid ${name}`);
  return v;
}
function culture(v:WorldCultureId):WorldCultureId {
  if(!WORLD_CULTURE_IDS.includes(v)) throw new Error("Invalid culture ID");
  return v;
}
function list<T>(values:readonly T[],max:number,name:string,parse:(value:T)=>T,order:(a:T,b:T)=>number):readonly T[] {
  if(!Array.isArray(values)||values.length>max) throw new Error(`Invalid ${name} list`);
  const parsed=values.map(parse).sort(order);
  if(new Set(parsed).size!==parsed.length) throw new Error(`Duplicate ${name}`);
  return Object.freeze(parsed);
}
function affinity(a:WorldRegionalAffinityV2):WorldRegionalAffinityV2 {
  if(!a) throw new Error("Invalid affinity");
  return Object.freeze({
    mountain:integer(a.mountain,0,1000,"mountain"),gentleness:integer(a.gentleness,0,1000,"gentleness"),
    climate:integer(a.climate,0,1000,"climate"),fertility:integer(a.fertility,0,1000,"fertility"),
    water:integer(a.water,0,1000,"water"),cave:integer(a.cave,0,1000,"cave"),
    trade:integer(a.trade,0,1000,"trade"),resource:integer(a.resource,0,1000,"resource"),
  });
}
function profile(p:WorldCultureProfileV1):WorldCultureProfileV1 {
  if(!p||p.schemaVersion!==WORLD_CULTURE_PROFILE_SCHEMA_VERSION) throw new Error("Invalid culture profile version");
  const id=culture(p.id);
  const compatibleFrontierCultures=list(p.compatibleFrontierCultures,10,"frontier culture",culture,compare);
  if(compatibleFrontierCultures.includes(id)) throw new Error("Culture cannot be its own foreign frontier");
  const affinityWeights=affinity(p.affinityWeights);
  if(Object.values(affinityWeights).every(value=>value===0)) throw new Error("Empty affinity weights");
  const styleProfileIds=list(p.styleProfileIds,32,"style profile",v=>token(v,"style profile"),compare);
  const structureKitIds=list(p.structureKitIds,32,"structure kit",v=>token(v,"structure kit"),compare);
  const materialProfileIds=list(p.materialProfileIds,64,"material profile",v=>integer(v,1,65535,"material profile"),(a,b)=>a-b);
  if(!styleProfileIds.length||!structureKitIds.length||!materialProfileIds.length) throw new Error("Missing cultural references");
  return Object.freeze({schemaVersion:WORLD_CULTURE_PROFILE_SCHEMA_VERSION,id,compatibleFrontierCultures,affinityWeights,
    minimumSuitabilityPermille:integer(p.minimumSuitabilityPermille,0,1000,"suitability threshold"),
    settlementQuota:integer(p.settlementQuota,0,MAX_SETTLEMENTS_PER_CULTURE,"settlement quota"),
    maximumDiasporaPermille:integer(p.maximumDiasporaPermille,0,100,"diaspora threshold"),
    layoutProfileId:token(p.layoutProfileId,"layout"),orientationProfileId:token(p.orientationProfileId,"orientation"),
    defenceProfileId:token(p.defenceProfileId,"defence"),styleProfileIds,structureKitIds,materialProfileIds});
}
function cellId(a:WorldRegionalCellAddressV2):string {return `zone-${a.x}-${a.z}`;}
function cell(c:WorldRegionalTerrainCellV2):WorldRegionalTerrainCellV2 {
  if(!c||!c.address||typeof c.settlementAllowed!=="boolean") throw new Error("Invalid terrain cell");
  const address=Object.freeze({x:integer(c.address.x,0,X-1,"cell x"),z:integer(c.address.z,0,Z-1,"cell z")});
  if(!WORLD_WATER_KINDS.includes(c.waterKind)) throw new Error("Invalid water kind");
  if(!["none","land","bridge","pontoon"].includes(c.roadAccess)) throw new Error("Invalid road access");
  if(c.roadAccess==="none" ? c.roadNetworkId!==null : c.roadNetworkId===null) throw new Error("Invalid road network");
  if(c.roadAccess!=="none" && (c.waterKind==="land" ? c.roadAccess!=="land" : c.roadAccess==="land")) {
    throw new Error("Road access contradicts terrain water");
  }
  return Object.freeze({address,coreCultureId:c.coreCultureId===null?null:culture(c.coreCultureId),affinities:affinity(c.affinities),
    waterKind:c.waterKind,settlementAllowed:c.settlementAllowed,roadAccess:c.roadAccess,
    roadNetworkId:c.roadNetworkId===null?null:token(c.roadNetworkId,"road network")});
}
function adjacent(a:WorldRegionalCellAddressV2):string[] {
  return [{x:(a.x+X-1)%X,z:a.z},{x:(a.x+1)%X,z:a.z},{x:a.x,z:a.z-1},{x:a.x,z:a.z+1}]
    .filter(next=>next.z>=0&&next.z<Z).map(cellId).sort(compare);
}
function owner(a:WorldRegionalCellAddressV2):WorldZoneAddress {
  const zone=worldPositionToWorldAddress((a.x+0.5)*zoneSizeM,(a.z+0.5)*zoneSizeM).zone;
  return Object.freeze({...zone,tile:Object.freeze(zone.tile)});
}
function suitability(p:WorldCultureProfileV1,c:WorldRegionalTerrainCellV2):number {
  const keys=Object.keys(p.affinityWeights) as (keyof WorldRegionalAffinityV2)[];
  const total=keys.reduce((sum,k)=>sum+p.affinityWeights[k],0);
  return Math.floor(keys.reduce((sum,k)=>sum+p.affinityWeights[k]*c.affinities[k],0)/total);
}
async function digest(value:unknown):Promise<string> {return sha256Hex(new TextEncoder().encode(JSON.stringify(value)));}
function flood(start:string,next:(id:string)=>readonly string[]):Map<string,string|null> {
  const parent=new Map<string,string|null>([[start,null]]);
  const queue=[start];
  for(let i=0;i<queue.length;i++) for(const other of next(queue[i]!)) {
    if(!parent.has(other)){parent.set(other,queue[i]!);queue.push(other);}
  }
  return parent;
}

/** Deterministic, bounded, authored regional civil planning. It builds no geometry,
 * assigns no authority and does not create settlements, structures or stock in a world. */
export async function bakeWorldRegionalCivilIndexV2(input:WorldRegionalCivilBakeInputV2):Promise<WorldRegionalCivilIndexV2> {
  if(input.schemaVersion!==WORLD_REGIONAL_CIVIL_SCHEMA_VERSION||input.worldId!=="origin-shard") throw new Error("Invalid regional schema/world");
  const identity={schemaVersion:WORLD_REGIONAL_CIVIL_SCHEMA_VERSION,worldId:input.worldId,
    atlasRevision:token(input.atlasRevision,"atlas revision"),generatorVersion:token(input.generatorVersion,"generator version"),
    terrainHash:token(input.terrainHash,"terrain hash",SHA)};
  if(!Array.isArray(input.profiles)||input.profiles.length!==WORLD_CULTURE_IDS.length) throw new Error("Exactly eleven culture profiles required");
  const profiles=input.profiles.map(profile).sort((a,b)=>compare(a.id,b.id));
  const profileMap=new Map(profiles.map(p=>[p.id,p]));
  if(profileMap.size!==WORLD_CULTURE_IDS.length) throw new Error("Duplicate culture profile");
  for(const p of profiles) for(const other of p.compatibleFrontierCultures) {
    if(!profileMap.get(other)!.compatibleFrontierCultures.includes(p.id)) throw new Error("Asymmetric frontier compatibility");
  }
  const profileRecords=await Promise.all(profiles.map(async p=>Object.freeze({profile:p,contentHash:await digest(p)})));
  const profileHashes=new Map(profileRecords.map(r=>[r.profile.id,r.contentHash]));
  if(!Array.isArray(input.cells)||input.cells.length<1||input.cells.length>MAX_WORLD_REGIONAL_CELLS) throw new Error("Invalid regional cell count");
  const cells=input.cells.map(cell).sort((a,b)=>compare(cellId(a.address),cellId(b.address)));
  const cellMap=new Map(cells.map(c=>[cellId(c.address),c]));
  if(cellMap.size!==cells.length) throw new Error("Duplicate regional cell");
  const adjacency=new Map(cells.map(c=>[cellId(c.address),adjacent(c.address).filter(id=>cellMap.has(id))]));
  const coreRegions=profiles.map(p=>{
    const core=cells.filter(c=>c.coreCultureId===p.id).map(c=>cellId(c.address));
    if(core.length===0) throw new Error(`Missing cultural core: ${p.id}`);
    const connected=flood(core[0]!,id=>adjacency.get(id)!.filter(next=>cellMap.get(next)!.coreCultureId===p.id));
    if(connected.size!==core.length) throw new Error(`Disconnected cultural core: ${p.id}`);
    return Object.freeze({cultureId:p.id,cellIds:Object.freeze(core)});
  });
  function locality(p:WorldCultureProfileV1,c:WorldRegionalTerrainCellV2):WorldRegionalSettlementV2["locality"] {
    if(c.coreCultureId===p.id) return "core";
    const adjacentCultures=adjacency.get(cellId(c.address))!.map(id=>cellMap.get(id)!.coreCultureId).filter(id=>id!==null);
    const foreignCompatible=c.coreCultureId===null||p.compatibleFrontierCultures.includes(c.coreCultureId);
    return foreignCompatible&&adjacentCultures.includes(p.id)&&adjacentCultures.every(id=>id===p.id||p.compatibleFrontierCultures.includes(id))?"frontier":"diaspora";
  }
  const chosen=new Set<string>();
  const settlements:WorldRegionalSettlementV2[]=[];
  const placementByCulture=new Map(profiles.map(p=>[p.id,{cultureId:p.id,core:0,frontier:0,diaspora:0,total:0}]));
  const ranked=new Map(profiles.map(p=>[p.id,cells.filter(c=>c.settlementAllowed&&c.roadAccess!=="none"&&c.roadNetworkId!==null)
    .map(c=>({c,region:locality(p,c),score:suitability(p,c)})).filter(r=>r.score>=p.minimumSuitabilityPermille)
    .sort((a,b)=>b.score-a.score||compare(cellId(a.c.address),cellId(b.c.address)))]));
  // All cores claim available cells before any frontiers; all frontiers precede diaspora.
  for(const region of ["core","frontier","diaspora"] as const) for(const p of profiles) {
    const metric=placementByCulture.get(p.id)!;
    const cap=Math.floor(p.settlementQuota*p.maximumDiasporaPermille/1000);
    for(const r of ranked.get(p.id)!) {
      if(metric.total>=p.settlementQuota||(region==="diaspora"&&metric.diaspora>=cap)) break;
      const id=cellId(r.c.address);
      if(r.region!==region||chosen.has(id)) continue;
      chosen.add(id);
      metric[region]++; metric.total++;
      settlements.push(Object.freeze({id:`settlement-${p.id}-${id}`,cultureId:p.id,profileHash:profileHashes.get(p.id)!,
        address:r.c.address,owner:owner(r.c.address),locality:region,suitabilityPermille:r.score,roadNetworkId:r.c.roadNetworkId!,
        aquaticAccess:r.c.waterKind!=="land",layoutProfileId:p.layoutProfileId,orientationProfileId:p.orientationProfileId,defenceProfileId:p.defenceProfileId}));
    }
  }
  const placement=profiles.map(p=>{
    const record=placementByCulture.get(p.id)!;
    if(record.total!==p.settlementQuota) throw new Error(`Insufficient eligible regional settlement cells: ${p.id}`);
    return Object.freeze(record);
  });
  if(!settlements.length) throw new Error("No settlements requested");
  settlements.sort((a,b)=>compare(a.id,b.id));
  const regionalPlacementPermille=Math.floor(1000*placement.reduce((sum,p)=>sum+p.core+p.frontier,0)/settlements.length);
  if(regionalPlacementPermille<850) throw new Error("Insufficient regional settlement placement");
  const networks=new Map<string,WorldRegionalSettlementV2[]>();
  for(const s of settlements) {
    const group=networks.get(s.roadNetworkId);
    if(group) group.push(s); else networks.set(s.roadNetworkId,[s]);
  }
  const routes:WorldRegionalRoadV2[]=[];
  const segmentMap=new Map<string,WorldRegionalRoadSegmentV2>();
  for(const [networkId,group] of [...networks].sort((a,b)=>compare(a[0],b[0]))) {
    const root=group[0]!;
    const start=cellId(root.address);
    const paths=flood(start,id=>adjacency.get(id)!.filter(next=>cellMap.get(next)!.roadNetworkId===networkId));
    for(const target of group.slice(1)) {
      const end=cellId(target.address);
      if(!paths.has(end)) throw new Error(`Disconnected road network: ${networkId}`);
      const reversed=[end];
      let previous=paths.get(end)!;
      while(previous!==null){reversed.push(previous);previous=paths.get(previous)!;}
      const path=reversed.reverse();
      const segmentIds:string[]=[];
      for(let i=1;i<path.length;i++) {
        const pair=[path[i-1]!,path[i]!].sort(compare);
        const from=cellMap.get(pair[0]!)!;
        const to=cellMap.get(pair[1]!)!;
        const id=`road-${pair[0]}-${pair[1]}`;
        segmentIds.push(id);
        if(!segmentMap.has(id)) {
          if(from.roadAccess==="none"||to.roadAccess==="none") throw new Error("Road path crossed blocked terrain");
          segmentMap.set(id,Object.freeze({id,fromCellId:pair[0]!,toCellId:pair[1]!,ownerTile:owner(from.address).tile,
            crossesWrappedSeam:Math.abs(from.address.x-to.address.x)===X-1,fromRoadAccess:from.roadAccess,toRoadAccess:to.roadAccess}));
        }
      }
      routes.push(Object.freeze({id:`route-${root.id}-${target.id}`,networkId,fromSettlementId:root.id,toSettlementId:target.id,
        cellIds:Object.freeze(path),segmentIds:Object.freeze(segmentIds)}));
    }
  }
  const segments=[...segmentMap.values()].sort((a,b)=>compare(a.id,b.id));
  interface TileRecords {tile:WorldTileKey;ownedSettlementIds:string[];ownedSegmentIds:string[];crossTileSegmentIds:string[]}
  const tileRecords=new Map<string,TileRecords>();
  function tileRecord(tile:WorldTileKey):TileRecords {
    const key=`${tile.tx}:${tile.tz}`;
    let value=tileRecords.get(key);
    if(!value){value={tile,ownedSettlementIds:[],ownedSegmentIds:[],crossTileSegmentIds:[]};tileRecords.set(key,value);}
    return value;
  }
  for(const s of settlements) tileRecord(s.owner.tile).ownedSettlementIds.push(s.id);
  for(const segment of segments) {
    const from=tileRecord(segment.ownerTile);
    const to=tileRecord(owner(cellMap.get(segment.toCellId)!.address).tile);
    from.ownedSegmentIds.push(segment.id);
    if(from!==to){from.crossTileSegmentIds.push(segment.id);to.crossTileSegmentIds.push(segment.id);}
  }
  const tiles=[...tileRecords.values()].sort((a,b)=>a.tile.tz-b.tile.tz||a.tile.tx-b.tile.tx).map(r=>Object.freeze({
    tile:r.tile,ownedSettlementIds:Object.freeze(r.ownedSettlementIds.sort(compare)),ownedSegmentIds:Object.freeze(r.ownedSegmentIds.sort(compare)),
    crossTileSegmentIds:Object.freeze(r.crossTileSegmentIds.sort(compare))}));
  const inputHash=await digest({...identity,profiles,cells});
  const payload={...identity,inputHash,profiles:Object.freeze(profileRecords),coreRegions:Object.freeze(coreRegions),
    settlements:Object.freeze(settlements),routes:Object.freeze(routes),segments:Object.freeze(segments),tiles:Object.freeze(tiles),
    placement:Object.freeze(placement),regionalPlacementPermille};
  return Object.freeze({...payload,contentHash:await digest(payload)});
}
