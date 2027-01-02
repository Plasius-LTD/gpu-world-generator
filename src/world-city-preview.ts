import { sha256Hex } from "./world-atlas-codec";
import { ORIGIN_SHARD_ATLAS_SPEC, worldLocalZoneBounds, type WorldLocalZoneAddress } from "./world-atlas-contracts";
import { VoxelMaterial, VoxelMaterialIds, VOXEL_FIELD_STRIDE, WORLD_GENERATOR_COORDINATE_CONVENTION, buildVoxelCollisionMesh,
  type VoxelChunk, type VoxelMaterialId, type VoxelCollisionMesh } from "./voxels";

export const WORLD_CITY_PREVIEW_SCHEMA_VERSION = 2 as const;
export const WORLD_CITY_PREVIEW_STAGES = Object.freeze(["earthworks","foundation","structure","finish"] as const);
export type WorldCityPreviewStage = typeof WORLD_CITY_PREVIEW_STAGES[number];
const TOKEN=/^[a-z0-9][a-z0-9._-]{0,127}$/u;
const SHA=/^[a-f0-9]{64}$/u;
const MAX_STRUCTURE_CELLS=4096;
const MAX_PLOTS=16;

export interface WorldCityCellV2 {readonly x:number;readonly y:number;readonly z:number}
export interface WorldCitySolidCellV2 extends WorldCityCellV2 {readonly materialId:VoxelMaterialId}
export interface WorldCityColumnV2 {readonly x:number;readonly z:number}
export interface WorldCitySourceV2 {
  readonly schemaVersion:typeof WORLD_CITY_PREVIEW_SCHEMA_VERSION;
  readonly worldId:"origin-shard";
  readonly atlasRevision:string;
  readonly localZone:WorldLocalZoneAddress;
  readonly slabY:number;
  readonly editRevision:number;
  readonly chunk:VoxelChunk;
  /** Host-approved mask: 1 may be changed, 0 is protected/unknown, even when air. */
  readonly editableMask:Uint8Array;
}
export interface WorldCityPlotV2 {
  readonly id:string;
  /** Half-open horizontal footprint in source cell indices; one-cell interior margin required. */
  readonly minX:number;
  readonly maxX:number;
  readonly minZ:number;
  readonly maxZ:number;
  /** Foundation occupies this integer cell; earth is prepared immediately below. */
  readonly foundationY:number;
  readonly entry:WorldCityColumnV2;
  readonly foundationMaterialId:VoxelMaterialId;
  /** Authored explicit solid cells above foundation; omission preserves openings. */
  readonly structure:readonly WorldCitySolidCellV2[];
}
export interface WorldCityRoadV2 {
  readonly id:string;
  readonly surfaceY:number;
  readonly materialId:VoxelMaterialId;
  readonly columns:readonly WorldCityColumnV2[];
}
export interface WorldCityPreviewInputV2 {
  readonly schemaVersion:typeof WORLD_CITY_PREVIEW_SCHEMA_VERSION;
  readonly source:WorldCitySourceV2;
  readonly expectedAtlasRevision:string;
  readonly expectedEditRevision:number;
  /** Trusted externally pinned occupancy/mask digest, not user authority. */
  readonly expectedSourceHash:string;
  readonly allowedConstructionMaterials:readonly VoxelMaterialId[];
  readonly cuttableMaterials:readonly VoxelMaterialId[];
  readonly fillMaterialId:VoxelMaterialId;
  readonly minimumSupportCells:number;
  readonly clearanceCells:number;
  readonly maxCutCells:number;
  readonly maxFillCells:number;
  readonly plots:readonly WorldCityPlotV2[];
  readonly road:WorldCityRoadV2;
}
export interface WorldCityCellChangeV2 extends WorldCityCellV2 {
  readonly beforeMaterialId:VoxelMaterialId;
  readonly afterMaterialId:VoxelMaterialId;
  readonly beforeDensity:number;
  readonly afterDensity:number;
}
export interface WorldCityPreviewStageReceiptV2 {
  readonly stage:WorldCityPreviewStage;
  readonly cellChanges:readonly WorldCityCellChangeV2[];
  readonly occupancyHash:string;
}
export interface WorldCityMaterialCountV2 {readonly materialId:VoxelMaterialId;readonly cells:number;readonly volumeM3:number}
export interface WorldCityPreviewV2 {
  readonly schemaVersion:typeof WORLD_CITY_PREVIEW_SCHEMA_VERSION;
  readonly worldId:"origin-shard";
  readonly atlasRevision:string;
  readonly editRevision:number;
  readonly localZone:WorldLocalZoneAddress;
  readonly slabY:number;
  readonly sourceHash:string;
  readonly planHash:string;
  readonly stages:readonly WorldCityPreviewStageReceiptV2[];
  readonly cut:readonly WorldCityMaterialCountV2[];
  readonly fill:readonly WorldCityMaterialCountV2[];
  readonly installed:readonly WorldCityMaterialCountV2[];
  readonly cutCells:number;
  readonly fillCells:number;
  readonly cutVolumeM3:number;
  readonly fillVolumeM3:number;
  readonly routeConnectedPlotIds:readonly string[];
  readonly finalOccupancyHash:string;
  readonly collisionHash:string;
  readonly previewHash:string;
  /** Disposable typed buffers; receipt pins occupancy, not environmental fields. */
  readonly chunk:VoxelChunk;
  readonly collision:VoxelCollisionMesh;
}
function integer(v:number,min:number,max:number,name:string):number {
  if(!Number.isSafeInteger(v)||v<min||v>max) throw new Error(`Invalid ${name}`);
  return v===0?0:v;
}
function token(v:string,name:string,pattern:RegExp=TOKEN):string {
  if(typeof v!=="string"||!pattern.test(v)) throw new Error(`Invalid ${name}`);
  return v;
}
function liquid(m:VoxelMaterialId):boolean {return m===VoxelMaterial.Water||m===VoxelMaterial.Lava||m===VoxelMaterial.Sludge;}
function material(v:VoxelMaterialId):VoxelMaterialId {
  if(!VoxelMaterialIds.includes(v)) throw new Error("Invalid voxel material ID");
  return v;
}
function solidMaterial(v:VoxelMaterialId):VoxelMaterialId {
  if(material(v)===VoxelMaterial.Air||liquid(v)) throw new Error("Construction material must be solid");
  return v;
}
function setMaterials(values:readonly VoxelMaterialId[],name:string):readonly VoxelMaterialId[] {
  if(!Array.isArray(values)||!values.length||values.length>VoxelMaterialIds.length) throw new Error(`Invalid ${name}`);
  const result=values.map(solidMaterial).sort((a,b)=>a-b);
  if(new Set(result).size!==result.length) throw new Error(`Duplicate ${name}`);
  return Object.freeze(result);
}
function compare(a:string,b:string):number{return a<b?-1:a>b?1:0;}
function cellKey(c:WorldCityCellV2):string{return `${c.x}:${c.y}:${c.z}`;}
function columnKey(c:WorldCityColumnV2):string{return `${c.x}:${c.z}`;}
function orderCell(a:WorldCityCellV2,b:WorldCityCellV2):number{return a.y-b.y||a.z-b.z||a.x-b.x;}
function orderColumn(a:WorldCityColumnV2,b:WorldCityColumnV2):number{return a.z-b.z||a.x-b.x;}
function adjacentColumn(c:WorldCityColumnV2):WorldCityColumnV2[]{return [{x:c.x-1,z:c.z},{x:c.x+1,z:c.z},{x:c.x,z:c.z-1},{x:c.x,z:c.z+1}];}
function adjacentCell(c:WorldCityCellV2):WorldCityCellV2[]{return [...adjacentColumn(c).map(a=>({...a,y:c.y})),{...c,y:c.y-1},{...c,y:c.y+1}];}
async function digest(v:unknown):Promise<string>{return sha256Hex(new TextEncoder().encode(JSON.stringify(v)));}
function sameTuple(a:readonly number[],b:readonly number[]):boolean{return a.length===b.length&&a.every((v,i)=>v===b[i]);}
function freezeAddress(a:WorldLocalZoneAddress):WorldLocalZoneAddress {
  return Object.freeze({zone:Object.freeze({tile:Object.freeze({tx:a.zone.tile.tx,tz:a.zone.tile.tz}),zx:a.zone.zx,zz:a.zone.zz}),lx:a.lx,lz:a.lz});
}
/** Copy and validate one host-supplied city slab, including its editable mask. */
export function snapshotWorldCityPreviewSourceV2(source:WorldCitySourceV2):WorldCitySourceV2 {
  if(source.schemaVersion!==2||source.worldId!=="origin-shard"||source.chunk.schemaVersion!==1) throw new Error("Invalid city source identity");
  const atlasRevision=token(source.atlasRevision,"atlas revision");
  const editRevision=integer(source.editRevision,0,Number.MAX_SAFE_INTEGER,"edit revision");
  const slabY=integer(source.slabY,ORIGIN_SHARD_ATLAS_SPEC.minYM/32,ORIGIN_SHARD_ATLAS_SPEC.maxYM/32-1,"slab");
  const zone=worldLocalZoneBounds(source.localZone);
  const chunk=source.chunk;
  const v=chunk.spec.voxelSize;
  if((v!==0.5&&v!==1)||chunk.spec.sizeX!==10/v||chunk.spec.sizeZ!==10/v||chunk.spec.sizeY!==32/v) throw new Error("Invalid city slab resolution");
  const min=[zone.minX,slabY*32,zone.minZ] as const,max=[zone.maxX,(slabY+1)*32,zone.maxZ] as const;
  if(!sameTuple(chunk.bounds.min,min)||!sameTuple(chunk.bounds.max,max)||
     chunk.key.cx!==zone.minX/10||chunk.key.cz!==zone.minZ/10||chunk.key.cy!==slabY) throw new Error("City chunk ownership mismatch");
  integer(chunk.key.seed,0,0xffffffff,"chunk seed");
  if(JSON.stringify(chunk.coordinateConvention)!==JSON.stringify(WORLD_GENERATOR_COORDINATE_CONVENTION)) throw new Error("Invalid voxel coordinates");
  const n=chunk.spec.sizeX*chunk.spec.sizeY*chunk.spec.sizeZ;
  if(!(chunk.density instanceof Float32Array)||!(chunk.materials instanceof Uint16Array)||!(chunk.fields instanceof Float32Array)||
     !(source.editableMask instanceof Uint8Array)||chunk.density.length!==n||chunk.materials.length!==n||source.editableMask.length!==n||
     chunk.fieldStride!==VOXEL_FIELD_STRIDE||chunk.fields.length!==n*VOXEL_FIELD_STRIDE) throw new Error("Invalid city source buffers");
  for(let i=0;i<n;i++){
    if(!Number.isFinite(chunk.density[i])||!VoxelMaterialIds.includes(chunk.materials[i] as VoxelMaterialId)||
       (source.editableMask[i]!==0&&source.editableMask[i]!==1)) throw new Error("Invalid city occupancy sample");
  }
  const copy:VoxelChunk=Object.freeze({...chunk,key:Object.freeze({seed:chunk.key.seed,cx:chunk.key.cx,cy:chunk.key.cy,cz:chunk.key.cz}),
    spec:Object.freeze({sizeX:chunk.spec.sizeX,sizeY:chunk.spec.sizeY,sizeZ:chunk.spec.sizeZ,voxelSize:v}),
    bounds:Object.freeze({min:Object.freeze(min),max:Object.freeze(max)}),density:new Float32Array(chunk.density),
    materials:new Uint16Array(chunk.materials),fields:new Float32Array(chunk.fields),coordinateConvention:WORLD_GENERATOR_COORDINATE_CONVENTION});
  return Object.freeze({schemaVersion:WORLD_CITY_PREVIEW_SCHEMA_VERSION,worldId:"origin-shard",atlasRevision,editRevision,slabY,
    localZone:freezeAddress(source.localZone),chunk:copy,editableMask:new Uint8Array(source.editableMask)});
}
function occupancy(chunk:VoxelChunk):unknown {
  return {key:chunk.key,spec:chunk.spec,bounds:chunk.bounds,density:Array.from(chunk.density),materials:Array.from(chunk.materials)};
}
async function sourceDigest(source:WorldCitySourceV2):Promise<string>{
  return digest({schemaVersion:source.schemaVersion,worldId:source.worldId,atlasRevision:source.atlasRevision,editRevision:source.editRevision,
    localZone:source.localZone,slabY:source.slabY,occupancy:occupancy(source.chunk),editableMask:Array.from(source.editableMask)});
}
/** Canonical physical occupancy pin, independent of the selected edit revision. */
export async function hashWorldCityPreviewOccupancyV2(source:WorldCitySourceV2):Promise<string>{return digest(occupancy(snapshotWorldCityPreviewSourceV2(source).chunk));}
/** Compute the canonical occupancy/mask pin of a host-owned, cell-centred local slab. */
export async function hashWorldCityPreviewSourceV2(source:WorldCitySourceV2):Promise<string>{return sourceDigest(snapshotWorldCityPreviewSourceV2(source));}
function flood<T>(root:T,key:(v:T)=>string,next:(v:T)=>readonly T[]):Set<string>{
  const seen=new Set<string>([key(root)]),queue=[root];
  for(let i=0;i<queue.length;i++) for(const n of next(queue[i]!)) if(!seen.has(key(n))){seen.add(key(n));queue.push(n);}
  return seen;
}

/** Physical-contact dry-run over one pinned local slab; no world writes, financial
 * quote, rights, hydrology solve, structural dynamics or authoritative commit. */
export async function previewWorldCityConstructionV2(input:WorldCityPreviewInputV2):Promise<WorldCityPreviewV2>{
  if(input.schemaVersion!==2) throw new Error("Invalid city preview schema");
  const source=snapshotWorldCityPreviewSourceV2(input.source);
  const atlasRevision=token(input.expectedAtlasRevision,"expected atlas revision");
  const editRevision=integer(input.expectedEditRevision,0,Number.MAX_SAFE_INTEGER,"expected edit revision");
  const expectedSourceHash=token(input.expectedSourceHash,"source hash",SHA);
  if(source.atlasRevision!==atlasRevision||source.editRevision!==editRevision) throw new Error("Stale city source");
  const chunk=source.chunk, {sizeX,sizeY,sizeZ,voxelSize}=chunk.spec;
  const count=chunk.density.length;
  const allowed=setMaterials(input.allowedConstructionMaterials,"construction materials");
  const cuttable=setMaterials(input.cuttableMaterials,"cuttable materials");
  const minimumSupportCells=integer(input.minimumSupportCells,1,sizeY-2,"support depth");
  const clearanceCells=integer(input.clearanceCells,1,sizeY-2,"clearance");
  const maxCutCells=integer(input.maxCutCells,0,count,"cut budget");
  const maxFillCells=integer(input.maxFillCells,0,count,"fill budget");
  function approved(id:VoxelMaterialId):VoxelMaterialId{
    if(!allowed.includes(solidMaterial(id))) throw new Error("Unapproved construction material");
    return id;
  }
  const fillMaterialId=approved(input.fillMaterialId);
  function column(c:WorldCityColumnV2):WorldCityColumnV2{
    return Object.freeze({x:integer(c.x,1,sizeX-2,"interior column x"),z:integer(c.z,1,sizeZ-2,"interior column z")});
  }
  function foundationY(y:number):number{return integer(y,minimumSupportCells,sizeY-clearanceCells-1,"foundation height");}
  if(!Array.isArray(input.plots)||input.plots.length<1||input.plots.length>MAX_PLOTS) throw new Error("Invalid plot count");
  const plots=input.plots.map((p:WorldCityPlotV2)=>{
    const id=token(p.id,"plot id");
    const minX=integer(p.minX,1,sizeX-2,"plot min x"),maxX=integer(p.maxX,minX+1,sizeX-1,"plot max x");
    const minZ=integer(p.minZ,1,sizeZ-2,"plot min z"),maxZ=integer(p.maxZ,minZ+1,sizeZ-1,"plot max z");
    const y=foundationY(p.foundationY),entry=column(p.entry);
    if(entry.x<minX||entry.x>=maxX||entry.z<minZ||entry.z>=maxZ||
       (entry.x!==minX&&entry.x!==maxX-1&&entry.z!==minZ&&entry.z!==maxZ-1)) throw new Error("Plot entry must lie on footprint boundary");
    if(!Array.isArray(p.structure)||p.structure.length<1||p.structure.length>MAX_STRUCTURE_CELLS) throw new Error("Invalid structure count");
    const structure=p.structure.map((c:WorldCitySolidCellV2)=>Object.freeze({x:integer(c.x,minX,maxX-1,"structure x"),
      y:integer(c.y,y+1,sizeY-2,"structure y"),z:integer(c.z,minZ,maxZ-1,"structure z"),materialId:approved(c.materialId)})).sort(orderCell);
    if(new Set(structure.map(cellKey)).size!==structure.length) throw new Error("Duplicate structure cell");
    return Object.freeze({id,minX,maxX,minZ,maxZ,foundationY:y,entry,foundationMaterialId:approved(p.foundationMaterialId),structure:Object.freeze(structure)});
  }).sort((a,b)=>compare(a.id,b.id));
  if(new Set(plots.map(p=>p.id)).size!==plots.length||plots.reduce((n,p)=>n+p.structure.length,0)>MAX_STRUCTURE_CELLS) throw new Error("Duplicate plots or oversized structure");
  const roadY=foundationY(input.road.surfaceY);
  if(!Array.isArray(input.road.columns)||!input.road.columns.length||input.road.columns.length>sizeX*sizeZ) throw new Error("Invalid road columns");
  const road=Object.freeze({id:token(input.road.id,"road id"),surfaceY:roadY,materialId:approved(input.road.materialId),
    columns:Object.freeze(input.road.columns.map(column).sort(orderColumn))});
  const roadMap=new Map(road.columns.map(c=>[columnKey(c),c]));
  if(roadMap.size!==road.columns.length) throw new Error("Duplicate road column");
  if(flood(road.columns[0]!,columnKey,c=>adjacentColumn(c).filter(n=>roadMap.has(columnKey(n)))).size!==roadMap.size) throw new Error("Disconnected road");
  const workColumns=new Map<string,{readonly column:WorldCityColumnV2;readonly y:number;readonly materialId:VoxelMaterialId;readonly stage:"foundation"|"finish"}>();
  for(const p of plots){
    if(p.foundationY!==roadY||!adjacentColumn(p.entry).some(c=>roadMap.has(columnKey(c)))) throw new Error("Plot entry disconnected from same-level road");
    for(let z=p.minZ;z<p.maxZ;z++)for(let x=p.minX;x<p.maxX;x++){
      const c=Object.freeze({x,z}),key=columnKey(c);
      if(workColumns.has(key)) throw new Error("Overlapping plot footprint");
      workColumns.set(key,{column:c,y:p.foundationY,materialId:p.foundationMaterialId,stage:"foundation"});
    }
    const cells=new Map(p.structure.map(c=>[cellKey(c),c]));
    const anchored=p.structure.filter(c=>c.y===p.foundationY+1);
    const rooted=new Set<string>();
    for(const root of anchored) if(!rooted.has(cellKey(root))){
      for(const k of flood<WorldCityCellV2>(root,cellKey,c=>adjacentCell(c).filter(n=>cells.has(cellKey(n))))) rooted.add(k);
    }
    if(rooted.size!==p.structure.length) throw new Error("Unsupported structure: no face-connected foundation anchor");
    for(let y=p.foundationY+1;y<=p.foundationY+clearanceCells;y++){
      if(cells.has(cellKey({...p.entry,y}))) throw new Error("Structure blocks entry clearance");
    }
  }
  for(const c of road.columns){
    const key=columnKey(c);
    if(workColumns.has(key)) throw new Error("Road overlaps plot footprint");
    workColumns.set(key,{column:c,y:roadY,materialId:road.materialId,stage:"finish"});
  }
  const sourceHash=await sourceDigest(source);
  if(sourceHash!==expectedSourceHash) throw new Error("City source hash mismatch");
  const planHash=await digest({atlasRevision,editRevision,sourceHash,allowed,cuttable,fillMaterialId,minimumSupportCells,clearanceCells,maxCutCells,maxFillCells,plots,road});
  const index=(c:WorldCityCellV2):number=>c.x+sizeX*(c.z+sizeZ*c.y);
  const at=(c:WorldCityCellV2):VoxelMaterialId=>chunk.materials[index(c)] as VoxelMaterialId;
  const air=(c:WorldCityCellV2):boolean=>at(c)===VoxelMaterial.Air&&chunk.density[index(c)]!<0;
  const solid=(c:WorldCityCellV2):boolean=>at(c)!==VoxelMaterial.Air&&!liquid(at(c))&&chunk.density[index(c)]!>=0;
  const cutCounts=new Map<VoxelMaterialId,number>(),fillCounts=new Map<VoxelMaterialId,number>(),installedCounts=new Map<VoxelMaterialId,number>();
  const increment=(counts:Map<VoxelMaterialId,number>,id:VoxelMaterialId):void=>{counts.set(id,(counts.get(id)??0)+1);};
  let cutCells=0,fillCells=0;
  const changes=new Map<WorldCityPreviewStage,WorldCityCellChangeV2[]>(WORLD_CITY_PREVIEW_STAGES.map(s=>[s,[]]));
  function write(stage:WorldCityPreviewStage,c:WorldCityCellV2,id:VoxelMaterialId):void{
    const i=index(c),before=at(c);
    if(source.editableMask[i]!==1) throw new Error("Protected or unknown city cell");
    if(liquid(before)) throw new Error("Liquid requires authoritative hydrology validation");
    const beforeDensity=chunk.density[i]!;
    const afterDensity=id===VoxelMaterial.Air?-voxelSize/2:voxelSize/2;
    chunk.materials[i]=id;
    chunk.density[i]=afterDensity;
    changes.get(stage)!.push(Object.freeze({x:c.x,y:c.y,z:c.z,beforeMaterialId:before,afterMaterialId:id,beforeDensity,afterDensity}));
  }
  const sortedColumns=[...workColumns.values()].sort((a,b)=>orderColumn(a.column,b.column));
  for(const task of sortedColumns){
    const c=task.column,y=task.y;
    let top=-1;
    for(let k=sizeY-1;k>=0;k--){
      const v={...c,y:k};
      if(liquid(at(v))) throw new Error("Liquid requires authoritative hydrology validation");
      if(solid(v)&&top===-1) top=k;
      if(!solid(v)&&!air(v)) throw new Error("Ambiguous terrain occupancy");
    }
    if(top<0) throw new Error("No dry terrain support in slab");
    const supportTop=Math.min(top,y-1);
    if(supportTop-minimumSupportCells+1<0) throw new Error("Insufficient support depth in slab");
    for(let k=supportTop;k>supportTop-minimumSupportCells;k--) if(!solid({...c,y:k})) throw new Error("Unsupported foundation terrain");
    for(let k=y;k<=top;k++){
      const v={...c,y:k};
      if(solid(v)){
        const id=at(v);
        if(!cuttable.includes(id)) throw new Error("Terrain material is not cuttable");
        if(++cutCells>maxCutCells) throw new Error("Cut budget exceeded");
        increment(cutCounts,id);write("earthworks",v,VoxelMaterial.Air);
      }
    }
    for(let k=top+1;k<y;k++){
      const v={...c,y:k};
      if(!air(v)) throw new Error("Fill cell is blocked");
      if(++fillCells>maxFillCells) throw new Error("Fill budget exceeded");
      increment(fillCounts,fillMaterialId);write("earthworks",v,fillMaterialId);
    }
    if(!solid({...c,y:y-1})) throw new Error("Prepared terrain lacks contact");
  }
  const stages:WorldCityPreviewStageReceiptV2[]=[];
  async function stageReceipt(stage:WorldCityPreviewStage):Promise<void>{
    stages.push(Object.freeze({stage,cellChanges:Object.freeze(changes.get(stage)!.sort(orderCell)),occupancyHash:await digest(occupancy(chunk))}));
  }
  await stageReceipt("earthworks");
  for(const task of sortedColumns.filter(t=>t.stage==="foundation")){
    const c={...task.column,y:task.y};
    if(!air(c)||!solid({...c,y:c.y-1})) throw new Error("Foundation clearance/contact failed");
    write("foundation",c,task.materialId);increment(installedCounts,task.materialId);
  }
  await stageReceipt("foundation");
  for(const p of plots)for(const c of p.structure){
    if(!air(c)) throw new Error("Structure collision");
    write("structure",c,c.materialId);increment(installedCounts,c.materialId);
  }
  await stageReceipt("structure");
  for(const task of sortedColumns.filter(t=>t.stage==="finish")){
    const c={...task.column,y:task.y};
    if(!air(c)||!solid({...c,y:c.y-1})) throw new Error("Road clearance/contact failed");
    write("finish",c,task.materialId);increment(installedCounts,task.materialId);
  }
  for(const c of [...road.columns,...plots.map(p=>p.entry)]) for(let y=roadY+1;y<=roadY+clearanceCells;y++){
    if(!air({...c,y})) throw new Error("Finished road or entry lacks clearance");
  }
  await stageReceipt("finish");
  const collision=buildVoxelCollisionMesh(chunk);
  const finalOccupancyHash=stages[stages.length-1]!.occupancyHash;
  const collisionHash=await digest(collision);
  const volume=voxelSize**3;
  const summarize=(counts:Map<VoxelMaterialId,number>):readonly WorldCityMaterialCountV2[]=>Object.freeze([...counts].sort((a,b)=>a[0]-b[0]).map(([materialId,cells])=>
    Object.freeze({materialId,cells,volumeM3:cells*volume})));
  const payload={schemaVersion:WORLD_CITY_PREVIEW_SCHEMA_VERSION,worldId:"origin-shard" as const,atlasRevision,editRevision,localZone:source.localZone,slabY:source.slabY,
    sourceHash,planHash,stages:Object.freeze(stages),cut:summarize(cutCounts),fill:summarize(fillCounts),installed:summarize(installedCounts),cutCells,fillCells,
    cutVolumeM3:cutCells*volume,fillVolumeM3:fillCells*volume,routeConnectedPlotIds:Object.freeze(plots.map(p=>p.id)),finalOccupancyHash,collisionHash};
  return Object.freeze({...payload,previewHash:await digest(payload),chunk,collision});
}
