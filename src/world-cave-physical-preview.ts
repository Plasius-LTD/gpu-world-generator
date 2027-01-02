import { sha256Hex } from "./world-atlas-codec";
import { ORIGIN_SHARD_ATLAS_SPEC } from "./world-atlas-contracts";
import { WORLD_SUBTERRANEAN_SCHEMA_VERSION, MAX_WORLD_SUBTERRANEAN_CELLS,
  type WorldSubterraneanIndexV2, type WorldSubterraneanNodeV2 } from "./world-subterranean";
import { hashWorldCityPreviewSourceV2, type WorldCitySourceV2, type WorldCityCellChangeV2 } from "./world-city-preview";
import { buildVoxelCollisionMesh, VoxelMaterial, VoxelMaterialIds, type VoxelChunk, type VoxelCollisionMesh, type VoxelMaterialId } from "./voxels";

export const WORLD_CAVE_PHYSICAL_PREVIEW_SCHEMA_VERSION=2 as const;
export const MAX_WORLD_CAVE_PHYSICAL_SLABS=4 as const;
export const MAX_WORLD_CAVE_PHYSICAL_NODES=32 as const;
export const MAX_WORLD_CAVE_PHYSICAL_CELLS=16_384 as const;
export const MAX_WORLD_CAVE_COLLIDER_FACES=60_000 as const;
const SHA=/^[a-f0-9]{64}$/u;
const TOKEN=/^[a-z0-9][a-z0-9._-]{0,127}$/u;

export interface WorldCavePhysicalSourceV2 {
  /** Reuses the trusted pinned cell-centred local-slab occupancy/mask contract. */
  readonly source:WorldCitySourceV2;
  readonly expectedSourceHash:string;
  readonly expectedEditRevision:number;
}
export interface WorldCavePhysicalSupportV2 {
  readonly nodeId:string;
  /** Grid-cell offsets relative to the selected chamber centre. */
  readonly offsetX:number;
  readonly offsetZ:number;
  readonly materialId:VoxelMaterialId;
}
export interface WorldCavePhysicalPreviewInputV2 {
  readonly schemaVersion:typeof WORLD_CAVE_PHYSICAL_PREVIEW_SCHEMA_VERSION;
  readonly atlasRevision:string;
  readonly index:WorldSubterraneanIndexV2;
  readonly expectedIndexHash:string;
  readonly sources:readonly WorldCavePhysicalSourceV2[];
  readonly selectedNodeIds:readonly string[];
  /** Authored dimensions in source-grid cells, not geological constants. */
  readonly roomWidthCells:number;
  readonly roomHeightCells:number;
  readonly passageWidthCells:number;
  readonly passageHeightCells:number;
  readonly cuttableMaterials:readonly VoxelMaterialId[];
  readonly supportMaterials:readonly VoxelMaterialId[];
  readonly supports:readonly WorldCavePhysicalSupportV2[];
  readonly maxCarvedCells:number;
  readonly maxCutCells:number;
  readonly maxSupportCells:number;
  readonly maxColliderFaces:number;
}
export interface WorldCavePhysicalSlabV2 {
  readonly slabId:string;
  readonly sourceHash:string;
  readonly editRevision:number;
  readonly changes:readonly WorldCityCellChangeV2[];
  readonly occupancyHash:string;
  readonly collisionHash:string;
  readonly chunk:VoxelChunk;
  readonly collision:VoxelCollisionMesh;
}
export interface WorldCavePhysicalPreviewV2 {
  readonly schemaVersion:typeof WORLD_CAVE_PHYSICAL_PREVIEW_SCHEMA_VERSION;
  readonly atlasRevision:string;
  readonly indexHash:string;
  readonly selectedNodeIds:readonly string[];
  readonly selectedEdgeIds:readonly string[];
  readonly voxelSize:0.5|1;
  readonly carvedAirCells:number;
  readonly cutCells:number;
  readonly cutVolumeM3:number;
  readonly supportCells:number;
  readonly supportVolumeM3:number;
  readonly cutMaterials:readonly {readonly materialId:VoxelMaterialId;readonly cells:number}[];
  readonly installedSupports:readonly {readonly materialId:VoxelMaterialId;readonly cells:number}[];
  readonly collisionFaceCount:number;
  readonly planHash:string;
  readonly previewHash:string;
  /** Disposable typed chunks; occupancy hashes pin actual density/material deltas. */
  readonly slabs:readonly WorldCavePhysicalSlabV2[];
}
interface GridCell {readonly x:number;readonly y:number;readonly z:number}
interface WorkSlab {
  readonly slabId:string;readonly sourceHash:string;readonly editRevision:number;
  readonly chunk:VoxelChunk;readonly editableMask:Uint8Array;readonly changes:WorldCityCellChangeV2[];
}
const compare=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const cellKey=(c:GridCell):string=>`${c.x}:${c.y}:${c.z}`;
const slabKey=(x:number,y:number,z:number):string=>`${x}:${y}:${z}`;
function integer(v:number,min:number,max:number,name:string):number {
  if(!Number.isSafeInteger(v)||v<min||v>max) throw new Error(`Invalid ${name}`);
  return v===0?0:v;
}
function token(v:string,name:string,pattern:RegExp=TOKEN):string {
  if(typeof v!=="string"||!pattern.test(v))throw new Error(`Invalid ${name}`);
  return v;
}
function liquid(m:VoxelMaterialId):boolean{return m===VoxelMaterial.Water||m===VoxelMaterial.Lava||m===VoxelMaterial.Sludge;}
function solidMaterial(m:VoxelMaterialId):VoxelMaterialId{
  if(!VoxelMaterialIds.includes(m)||m===VoxelMaterial.Air||liquid(m))throw new Error("Invalid cave solid material");
  return m;
}
function palette(values:readonly VoxelMaterialId[],name:string):readonly VoxelMaterialId[]{
  if(!Array.isArray(values)||!values.length||values.length>VoxelMaterialIds.length)throw new Error(`Invalid ${name} palette`);
  const result=values.map(solidMaterial).sort((a,b)=>a-b);
  if(new Set(result).size!==result.length)throw new Error(`Duplicate ${name} palette`);
  return Object.freeze(result);
}
async function digest(v:unknown):Promise<string>{return sha256Hex(new TextEncoder().encode(JSON.stringify(v)));}
function occupancy(chunk:VoxelChunk):unknown{return {key:chunk.key,spec:chunk.spec,bounds:chunk.bounds,density:Array.from(chunk.density),materials:Array.from(chunk.materials)};}
function orderCell(a:GridCell,b:GridCell):number{return a.y-b.y||a.z-b.z||a.x-b.x;}
function contiguous(start:GridCell,allowed:ReadonlyMap<string,GridCell>,neighbors:(c:GridCell)=>readonly GridCell[]):Set<string>{
  const visited=new Set([cellKey(start)]),queue=[start];
  for(let i=0;i<queue.length;i++)for(const c of neighbors(queue[i]!)){
    const key=cellKey(c);
    if(allowed.has(key)&&!visited.has(key)){visited.add(key);queue.push(c);}
  }
  return visited;
}
function normalizedChunk(chunk:VoxelChunk):VoxelChunk {
  const {seed,cx,cy,cz}=chunk.key,{sizeX,sizeY,sizeZ,voxelSize}=chunk.spec;
  return Object.freeze({...chunk,key:Object.freeze({seed,cx,cy,cz}),spec:Object.freeze({sizeX,sizeY,sizeZ,voxelSize}),
    bounds:Object.freeze({min:Object.freeze([...chunk.bounds.min] as [number,number,number]),max:Object.freeze([...chunk.bounds.max] as [number,number,number])})});
}
function shiftedNeighbor(own:VoxelChunk,neighbor:VoxelChunk):VoxelChunk{
  const width=ORIGIN_SHARD_ATLAS_SPEC.widthM;
  const last=width/ORIGIN_SHARD_ATLAS_SPEC.localZoneSizeM-1;
  const offset=own.key.cx===last&&neighbor.key.cx===0?width:own.key.cx===0&&neighbor.key.cx===last?-width:0;
  if(!offset)return neighbor;
  const min:[number,number,number]=[neighbor.bounds.min[0]+offset,neighbor.bounds.min[1],neighbor.bounds.min[2]];
  const max:[number,number,number]=[neighbor.bounds.max[0]+offset,neighbor.bounds.max[1],neighbor.bounds.max[2]];
  return Object.freeze({...neighbor,bounds:Object.freeze({min:Object.freeze(min),max:Object.freeze(max)})});
}

/** Actual bounded dry cave carving and support preview using trusted graph and
 * loaded slab occupancy. No terrain permit, persistent write or physical load solver. */
export async function previewWorldCavePhysicalMaterializationV2(input:WorldCavePhysicalPreviewInputV2):Promise<WorldCavePhysicalPreviewV2>{
  if(input.schemaVersion!==2)throw new Error("Invalid cave physical preview schema");
  const atlasRevision=token(input.atlasRevision,"atlas revision");
  const indexHash=token(input.expectedIndexHash,"cave index pin",SHA);
  const suppliedIndex=input.index;
  if(suppliedIndex.schemaVersion!==WORLD_SUBTERRANEAN_SCHEMA_VERSION||suppliedIndex.worldId!=="origin-shard"||suppliedIndex.atlasRevision!==atlasRevision||suppliedIndex.contentHash!==indexHash) {
    throw new Error("Cave graph identity mismatch");
  }
  if(!Array.isArray(suppliedIndex.nodes)||suppliedIndex.nodes.length>MAX_WORLD_SUBTERRANEAN_CELLS||
     !Array.isArray(suppliedIndex.edges)||suppliedIndex.edges.length>MAX_WORLD_SUBTERRANEAN_CELLS*3||
     !Array.isArray(suppliedIndex.components)||suppliedIndex.components.length>MAX_WORLD_SUBTERRANEAN_CELLS||
     !Array.isArray(suppliedIndex.tiles)||suppliedIndex.tiles.length>5000)throw new Error("Invalid cave graph bounds");
  const index=structuredClone(suppliedIndex);
  const {contentHash,...graphPayload}=index;
  if(await digest(graphPayload)!==contentHash)throw new Error("Cave graph checksum mismatch");
  if(!Array.isArray(input.sources)||!input.sources.length||input.sources.length>MAX_WORLD_CAVE_PHYSICAL_SLABS)throw new Error("Invalid loaded cave slab count");
  const slabs:WorkSlab[]=[];
  for(const evidence of input.sources){
    const supplied=evidence.source;
    const expectedSourceHash=token(evidence.expectedSourceHash,"slab source pin",SHA);
    if(supplied.atlasRevision!==atlasRevision||supplied.editRevision!==integer(evidence.expectedEditRevision,0,Number.MAX_SAFE_INTEGER,"slab edit revision")) {
      throw new Error("Cave slab revision mismatch");
    }
    // Establish a bounded detached working copy before async source validation.
    if(supplied.chunk.density.length>25_600||supplied.chunk.materials.length>25_600||supplied.chunk.fields.length>204_800||supplied.editableMask.length>25_600) {
      throw new Error("Invalid cave source bounds");
    }
    const source=structuredClone(supplied);
    if(await hashWorldCityPreviewSourceV2(source)!==expectedSourceHash)throw new Error("Cave slab source hash mismatch");
    const chunk=normalizedChunk(source.chunk);
    const id=slabKey(chunk.key.cx,chunk.key.cy,chunk.key.cz);
    slabs.push({slabId:id,sourceHash:expectedSourceHash,editRevision:source.editRevision,chunk,editableMask:source.editableMask,changes:[]});
  }
  slabs.sort((a,b)=>compare(a.slabId,b.slabId));
  const loaded=new Map(slabs.map(s=>[s.slabId,s]));
  if(loaded.size!==slabs.length)throw new Error("Duplicate loaded cave slab");
  const voxelSize=slabs[0]!.chunk.spec.voxelSize as 0.5|1;
  if(slabs.some(s=>s.chunk.spec.voxelSize!==voxelSize))throw new Error("Mixed cave slab resolutions");
  const horizontal=10/voxelSize,vertical=4/voxelSize,slabHeight=32/voxelSize;
  const worldX=ORIGIN_SHARD_ATLAS_SPEC.widthM/voxelSize;
  const worldZ=ORIGIN_SHARD_ATLAS_SPEC.heightM/voxelSize;
  const wrap=(x:number):number=>(x%worldX+worldX)%worldX;
  function normalize(c:GridCell):GridCell{return {x:wrap(c.x),y:c.y,z:c.z};}
  function neighbors(c:GridCell):GridCell[]{return [
    normalize({...c,x:c.x-1}),normalize({...c,x:c.x+1}),{...c,y:c.y-1},{...c,y:c.y+1},{...c,z:c.z-1},{...c,z:c.z+1},
  ];}
  function locate(c:GridCell):{slab:WorkSlab;local:GridCell;offset:number}|null{
    if(c.z<0||c.z>=worldZ)return null;
    const x=wrap(c.x),cx=Math.floor(x/horizontal),cy=Math.floor(c.y/slabHeight),cz=Math.floor(c.z/horizontal);
    const slab=loaded.get(slabKey(cx,cy,cz));
    if(!slab)return null;
    const local={x:x-cx*horizontal,y:c.y-cy*slabHeight,z:c.z-cz*horizontal};
    return {slab,local,offset:local.x+horizontal*(local.z+horizontal*local.y)};
  }
  function requireCell(c:GridCell){const location=locate(c);if(!location)throw new Error("Missing loaded cave destination or support slab");return location;}
  function solid(c:GridCell):boolean{
    const found=locate(c);
    if(!found)return false;
    const m=found.slab.chunk.materials[found.offset] as VoxelMaterialId;
    return m!==VoxelMaterial.Air&&!liquid(m)&&found.slab.chunk.density[found.offset]!>=0;
  }
  function air(c:GridCell):boolean{
    const found=locate(c);
    return found!==null&&found.slab.chunk.materials[found.offset]===VoxelMaterial.Air&&found.slab.chunk.density[found.offset]!<0;
  }
  function center(node:WorldSubterraneanNodeV2):GridCell{return {
    x:node.address.x*horizontal+Math.floor(horizontal/2),z:node.address.z*horizontal+Math.floor(horizontal/2),
    y:ORIGIN_SHARD_ATLAS_SPEC.minYM/voxelSize+node.address.y*vertical+Math.floor(vertical/2),
  };}
  const roomWidth=integer(input.roomWidthCells,3,horizontal-2,"room width");
  const roomHeight=integer(input.roomHeightCells,2,vertical-2,"room height");
  const passageWidth=integer(input.passageWidthCells,1,roomWidth,"passage width");
  const passageHeight=integer(input.passageHeightCells,1,roomHeight,"passage height");
  const cuttable=palette(input.cuttableMaterials,"cuttable");
  const supportMaterials=palette(input.supportMaterials,"support");
  const maxCarvedCells=integer(input.maxCarvedCells,1,MAX_WORLD_CAVE_PHYSICAL_CELLS,"carve budget");
  const maxCutCells=integer(input.maxCutCells,0,maxCarvedCells,"cut budget");
  const maxSupportCells=integer(input.maxSupportCells,0,maxCarvedCells,"support budget");
  const maxColliderFaces=integer(input.maxColliderFaces,1,MAX_WORLD_CAVE_COLLIDER_FACES,"collider face budget");
  if(!Array.isArray(input.selectedNodeIds)||!input.selectedNodeIds.length||input.selectedNodeIds.length>MAX_WORLD_CAVE_PHYSICAL_NODES)throw new Error("Invalid selected cave node count");
  const selectedNodeIds=input.selectedNodeIds.map(id=>token(id,"cave node ID")).sort(compare);
  const selectedSet=new Set(selectedNodeIds);
  if(selectedSet.size!==selectedNodeIds.length)throw new Error("Duplicate selected cave node");
  const nodes=index.nodes.filter(n=>selectedSet.has(n.id)).sort((a,b)=>compare(a.id,b.id));
  if(nodes.length!==selectedNodeIds.length)throw new Error("Unknown selected cave node");
  if(nodes.some(n=>n.waterHeadM!==null||n.chaosPooling))throw new Error("Selected cave requires authoritative groundwater handling");
  const nodeMap=new Map(nodes.map(n=>[n.id,n]));
  const edges=index.edges.filter(e=>selectedSet.has(e.fromNodeId)&&selectedSet.has(e.toNodeId)).sort((a,b)=>compare(a.id,b.id));
  const selectedEdgeIds=edges.map(e=>e.id);
  const carved=new Map<string,GridCell>();
  function add(c:GridCell):void{
    const n=normalize(c);requireCell(n);carved.set(cellKey(n),n);
    if(carved.size>maxCarvedCells)throw new Error("Cave carve budget exceeded");
  }
  function box(c:GridCell,wx:number,hy:number,wz:number):void{
    for(let y=c.y-Math.floor(hy/2);y<c.y-Math.floor(hy/2)+hy;y++)
      for(let z=c.z-Math.floor(wz/2);z<c.z-Math.floor(wz/2)+wz;z++)
        for(let x=c.x-Math.floor(wx/2);x<c.x-Math.floor(wx/2)+wx;x++)add({x,y,z});
  }
  for(const node of nodes)box(center(node),roomWidth,roomHeight,roomWidth);
  for(const edge of edges){
    const a=center(nodeMap.get(edge.fromNodeId)!),b=center(nodeMap.get(edge.toNodeId)!);
    const raw=b.x-a.x,dx=Math.abs(raw)>worldX/2?raw>0?raw-worldX:raw+worldX:raw;
    const dy=b.y-a.y,dz=b.z-a.z;
    if(Math.abs(dx)+Math.abs(dz)!==horizontal&&Math.abs(dy)!==vertical)throw new Error("Invalid cave edge displacement");
    if(Number(dx!==0)+Number(dy!==0)+Number(dz!==0)!==1)throw new Error("Non-cardinal cave edge");
    const distance=Math.abs(dx)+Math.abs(dy)+Math.abs(dz);
    for(let i=0;i<=distance;i++){
      const p={x:a.x+Math.sign(dx)*i,y:a.y+Math.sign(dy)*i,z:a.z+Math.sign(dz)*i};
      if(dx)box(p,1,passageHeight,passageWidth);
      else if(dz)box(p,passageWidth,passageHeight,1);
      else box(p,passageWidth,1,passageWidth);
    }
  }
  const roomCenter=center(nodes[0]!);
  const connected=contiguous(roomCenter,carved,neighbors);
  if(connected.size!==carved.size||nodes.some(n=>!connected.has(cellKey(center(n)))))throw new Error("Selected cave geometry is disconnected");
  if(!Array.isArray(input.supports)||input.supports.length>128)throw new Error("Invalid cave support count");
  const supports=input.supports.map((s:WorldCavePhysicalSupportV2)=>{
    if(!nodeMap.has(s.nodeId))throw new Error("Support node is not selected");
    const materialId=solidMaterial(s.materialId);
    if(!supportMaterials.includes(materialId))throw new Error("Unapproved cave support material");
    return Object.freeze({nodeId:s.nodeId,offsetX:integer(s.offsetX,-Math.floor(roomWidth/2),roomWidth-Math.floor(roomWidth/2)-1,"support x"),
      offsetZ:integer(s.offsetZ,-Math.floor(roomWidth/2),roomWidth-Math.floor(roomWidth/2)-1,"support z"),materialId});
  }).sort((a,b)=>compare(a.nodeId,b.nodeId)||a.offsetZ-b.offsetZ||a.offsetX-b.offsetX);
  if(nodes.some(n=>n.requiresSupport&&!supports.some(s=>s.nodeId===n.id)))throw new Error("Required cave support missing");
  const supportCells=new Map<string,{cell:GridCell;materialId:VoxelMaterialId}>();
  const contacts:{floor:GridCell;ceiling:GridCell}[]=[];
  for(const s of supports){
    const c=center(nodeMap.get(s.nodeId)!);
    const x=wrap(c.x+s.offsetX),z=c.z+s.offsetZ,low=c.y-Math.floor(roomHeight/2),high=low+roomHeight;
    contacts.push({floor:{x,y:low-1,z},ceiling:{x,y:high,z}});
    for(let y=low;y<high;y++){
      const cell={x,y,z},key=cellKey(cell);
      if(!carved.has(key)||supportCells.has(key))throw new Error("Duplicate or uncarved cave support cell");
      supportCells.set(key,{cell,materialId:s.materialId});
    }
  }
  if(supportCells.size>maxSupportCells)throw new Error("Cave support budget exceeded");
  const free=new Map([...carved].filter(([key])=>!supportCells.has(key)));
  if(!free.has(cellKey(roomCenter)))throw new Error("Cave support blocks centre");
  const afterSupport=contiguous(roomCenter,free,neighbors);
  if(afterSupport.size!==free.size||nodes.some(n=>!afterSupport.has(cellKey(center(n)))))throw new Error("Cave support blocks connected passage");
  const cutCounts=new Map<VoxelMaterialId,number>(),supportCounts=new Map<VoxelMaterialId,number>();
  const increment=(map:Map<VoxelMaterialId,number>,id:VoxelMaterialId)=>map.set(id,(map.get(id)??0)+1);
  let cutCells=0;
  function write(c:GridCell,id:VoxelMaterialId):void{
    const location=requireCell(c),{slab,offset,local}=location;
    if(slab.editableMask[offset]!==1)throw new Error("Protected or unknown cave cell");
    const beforeMaterialId=slab.chunk.materials[offset] as VoxelMaterialId,beforeDensity=slab.chunk.density[offset]!;
    if(liquid(beforeMaterialId))throw new Error("Liquid cave cell requires authoritative hydrology");
    const afterDensity=id===VoxelMaterial.Air?-voxelSize/2:voxelSize/2;
    slab.chunk.materials[offset]=id;slab.chunk.density[offset]=afterDensity;
    slab.changes.push(Object.freeze({...local,beforeMaterialId,afterMaterialId:id,beforeDensity,afterDensity}));
  }
  // An excavation next to liquid would alter hydrology even if its own cells are dry.
  // Every face-neighbour must also be present in the bounded source window.
  for(const c of carved.values())for(const n of neighbors(c)){
    const adjacent=requireCell(n);
    if(liquid(adjacent.slab.chunk.materials[adjacent.offset] as VoxelMaterialId))throw new Error("Liquid adjacency requires authoritative hydrology");
  }
  for(const c of [...carved.values()].sort(orderCell)){
    const {slab,offset}=requireCell(c);
    if(slab.editableMask[offset]!==1)throw new Error("Protected or unknown cave cell");
    const id=slab.chunk.materials[offset] as VoxelMaterialId;
    if(liquid(id))throw new Error("Liquid cave cell requires authoritative hydrology");
    if(air(c))continue;
    if(!solid(c))throw new Error("Ambiguous cave occupancy");
    if(!cuttable.includes(id))throw new Error("Cave material is not cuttable");
    if(++cutCells>maxCutCells)throw new Error("Cave cut budget exceeded");
    increment(cutCounts,id);write(c,VoxelMaterial.Air);
  }
  for(const contact of contacts){
    // Unknown support beyond the loaded data or a carved shaft is not a physical contact.
    const floor=requireCell(contact.floor),ceiling=requireCell(contact.ceiling);
    if(floor.slab.editableMask[floor.offset]!==1||ceiling.slab.editableMask[ceiling.offset]!==1||!solid(contact.floor)||!solid(contact.ceiling)) {
      throw new Error("Cave support lacks known floor or ceiling contact");
    }
  }
  for(const s of [...supportCells.values()].sort((a,b)=>orderCell(a.cell,b.cell))){
    if(!air(s.cell))throw new Error("Cave support collision");
    write(s.cell,s.materialId);increment(supportCounts,s.materialId);
  }
  for(const c of free.values())if(!air(c))throw new Error("Physical cave passage is blocked");
  // Preflight actual exposed faces before allocating potentially large collider buffers.
  let collisionFaceCount=0;
  for(const slab of slabs){
    const {cx,cy,cz}=slab.chunk.key;
    for(let y=0;y<slabHeight;y++)for(let z=0;z<horizontal;z++)for(let x=0;x<horizontal;x++){
      const c={x:cx*horizontal+x,y:cy*slabHeight+y,z:cz*horizontal+z};
      if(solid(c))for(const neighbor of neighbors(c))if(!solid(neighbor)){
        if(++collisionFaceCount>maxColliderFaces)throw new Error("Cave collider face budget exceeded");
      }
    }
  }
  const results:WorldCavePhysicalSlabV2[]=[];
  for(const slab of slabs){
    const chunk=slab.chunk,neighbors=slabs.filter(other=>other!==slab).map(other=>shiftedNeighbor(chunk,other.chunk));
    const collision=buildVoxelCollisionMesh(chunk,{neighborhood:{center:chunk,neighbors}});
    results.push(Object.freeze({slabId:slab.slabId,sourceHash:slab.sourceHash,editRevision:slab.editRevision,
      changes:Object.freeze(slab.changes),occupancyHash:await digest(occupancy(chunk)),collisionHash:await digest(collision),chunk,collision}));
  }
  if(results.reduce((sum,r)=>sum+r.collision.exposedFaceCount,0)!==collisionFaceCount)throw new Error("Cave collider seam mismatch");
  const planHash=await digest({atlasRevision,indexHash,sources:slabs.map(s=>({slabId:s.slabId,sourceHash:s.sourceHash,editRevision:s.editRevision})),
    selectedNodeIds,selectedEdgeIds,roomWidth,roomHeight,passageWidth,passageHeight,cuttable,supportMaterials,supports,maxCarvedCells,maxCutCells,maxSupportCells,maxColliderFaces});
  const summarize=(map:Map<VoxelMaterialId,number>)=>Object.freeze([...map].sort((a,b)=>a[0]-b[0]).map(([materialId,cells])=>Object.freeze({materialId,cells})));
  const payload={schemaVersion:WORLD_CAVE_PHYSICAL_PREVIEW_SCHEMA_VERSION,atlasRevision,indexHash,selectedNodeIds:Object.freeze(selectedNodeIds),
    selectedEdgeIds:Object.freeze(selectedEdgeIds),voxelSize,carvedAirCells:free.size,cutCells,cutVolumeM3:cutCells*voxelSize**3,
    supportCells:supportCells.size,supportVolumeM3:supportCells.size*voxelSize**3,cutMaterials:summarize(cutCounts),installedSupports:summarize(supportCounts),collisionFaceCount,planHash};
  const previewHash=await digest({...payload,slabs:results.map(r=>({slabId:r.slabId,sourceHash:r.sourceHash,editRevision:r.editRevision,changes:r.changes,occupancyHash:r.occupancyHash,collisionHash:r.collisionHash}))});
  return Object.freeze({...payload,previewHash,slabs:Object.freeze(results)});
}
