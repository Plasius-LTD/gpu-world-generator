import assert from "node:assert/strict";
import test from "node:test";
import {
  previewWorldCityConstructionV2, hashWorldCityPreviewSourceV2, WORLD_CITY_PREVIEW_STAGES,
  VoxelMaterial, materializeVoxelChunk, buildVoxelCollisionMesh, worldPositionToWorldAddress, sha256Hex,
  WORLD_ATLAS_SCHEMA_VERSION, composeWorldAtlasLayerManifestV2,
} from "../dist/index.js";

const M=VoxelMaterial;
const index=(chunk,x,y,z)=>x+chunk.spec.sizeX*(z+chunk.spec.sizeZ*y);
function put(chunk,x,y,z,id,density=id===M.Air?-0.5:0.5){
  const i=index(chunk,x,y,z);chunk.materials[i]=id;chunk.density[i]=density;
}
function source(voxelSize=1){
  const localZone=worldPositionToWorldAddress(99995,1005).localZone;
  const chunk=materializeVoxelChunk({key:{seed:17,cx:9999,cy:0,cz:100},spec:{sizeX:10/voxelSize,sizeY:32/voxelSize,sizeZ:10/voxelSize,voxelSize},climate:"temperate"});
  for(let x=0;x<chunk.spec.sizeX;x++)for(let z=0;z<chunk.spec.sizeZ;z++)for(let y=0;y<chunk.spec.sizeY;y++)put(chunk,x,y,z,y<=4?M.Soil:M.Air);
  put(chunk,1,5,1,M.Rock); // one metre/cell hill
  put(chunk,2,4,2,M.Air); // one metre/cell depression
  const editableMask=new Uint8Array(chunk.density.length).fill(1);
  return {schemaVersion:2,worldId:"origin-shard",atlasRevision:"fixture-city-v2",localZone,slabY:0,editRevision:7,chunk,editableMask};
}
function walls(minX,maxX,minZ,maxZ,entry){
  const cells=[];
  for(let y=6;y<8;y++)for(let z=minZ;z<maxZ;z++)for(let x=minX;x<maxX;x++){
    if((x===minX||x===maxX-1||z===minZ||z===maxZ-1)&&(x!==entry.x||z!==entry.z))cells.push({x,y,z,materialId:M.Cobble});
  }
  return cells;
}
const plot=(id,minX,maxX,entry)=>({id,minX,maxX,minZ:1,maxZ:4,foundationY:5,entry,foundationMaterialId:M.Rock,structure:walls(minX,maxX,1,4,entry)});
async function input(s=source(),patch={}){
  return {schemaVersion:2,source:s,expectedAtlasRevision:s.atlasRevision,expectedEditRevision:s.editRevision,
    expectedSourceHash:await hashWorldCityPreviewSourceV2(s),allowedConstructionMaterials:[M.Rock,M.Soil,M.Cobble,M.Road],cuttableMaterials:[M.Rock,M.Soil],
    fillMaterialId:M.Soil,minimumSupportCells:2,clearanceCells:2,maxCutCells:4,maxFillCells:4,
    plots:[plot("west-house",1,4,{x:3,z:2}),plot("east-house",5,8,{x:5,z:2})],
    road:{id:"main-road",surfaceY:5,materialId:M.Road,columns:[{x:4,z:1},{x:4,z:2},{x:4,z:3},{x:4,z:4}]},...patch};
}
const hash=v=>sha256Hex(new TextEncoder().encode(JSON.stringify(v)));
test("actual city occupancy and collision: two supported houses, connected road, open doors, staged exact cut/fill",async()=>{
  const s=source(),p=await input(s);
  const beforeMaterials=new Uint16Array(s.chunk.materials),beforeDensity=new Float32Array(s.chunk.density);
  const preview=await previewWorldCityConstructionV2(p);
  assert.deepEqual(s.chunk.materials,beforeMaterials);assert.deepEqual(s.chunk.density,beforeDensity);
  assert.deepEqual(preview.stages.map(s=>s.stage),WORLD_CITY_PREVIEW_STAGES);
  assert.equal(preview.cutCells,1);assert.equal(preview.fillCells,1);
  assert.equal(preview.cutVolumeM3,1);assert.equal(preview.fillVolumeM3,1);
  assert.deepEqual(preview.cut,[{materialId:M.Rock,cells:1,volumeM3:1}]);
  assert.deepEqual(preview.fill,[{materialId:M.Soil,cells:1,volumeM3:1}]);
  assert.deepEqual(preview.stages.map(s=>s.cellChanges.length),[2,18,28,4]);
  // Independently replay the exact staged density/material patches, including cut then foundation.
  const replayDensity=new Float32Array(beforeDensity),replayMaterials=new Uint16Array(beforeMaterials);
  for(const stage of preview.stages)for(const change of stage.cellChanges){
    const i=index(preview.chunk,change.x,change.y,change.z);
    assert.equal(replayDensity[i],change.beforeDensity);assert.equal(replayMaterials[i],change.beforeMaterialId);
    replayDensity[i]=change.afterDensity;replayMaterials[i]=change.afterMaterialId;
  }
  assert.deepEqual(replayDensity,preview.chunk.density);assert.deepEqual(replayMaterials,preview.chunk.materials);
  assert.deepEqual(preview.routeConnectedPlotIds,["east-house","west-house"]);
  assert.equal(preview.chunk.materials[index(preview.chunk,1,5,1)],M.Rock);
  assert.equal(preview.chunk.materials[index(preview.chunk,2,4,2)],M.Soil);
  assert.equal(preview.chunk.materials[index(preview.chunk,1,6,1)],M.Cobble);
  assert.equal(preview.chunk.materials[index(preview.chunk,4,5,2)],M.Road);
  for(let y=6;y<=7;y++)for(const x of [3,4,5])assert.equal(preview.chunk.materials[index(preview.chunk,x,y,2)],M.Air);
  assert.equal(preview.collision.solidVoxelCount,500-1+1+18+28+4);
  assert.equal(preview.collision.algorithm,"voxel-block-collider");
  assert.ok(preview.collision.positions.length>0);
  assert.deepEqual(preview.collision,buildVoxelCollisionMesh(preview.chunk));
  assert.equal(preview.collisionHash,await hash(preview.collision));
  const {chunk,collision,previewHash,...payload}=preview;
  assert.equal(await hash(payload),previewHash);
  assert.equal(chunk.bounds.min[0],99990);
  assert.equal(collision.bounds.max[0],100000);
  assert.ok(Object.isFrozen(preview.stages[0].cellChanges));
  assert.equal(WORLD_ATLAS_SCHEMA_VERSION,1);
  assert.equal(typeof composeWorldAtlasLayerManifestV2,"function");
});

test("canonical replay, independent source/plan hashes and 0.5m cell-volume evidence",async()=>{
  const p=await input(),first=await previewWorldCityConstructionV2(p);
  const reordered={...p,plots:p.plots.toReversed().map(p=>({...p,structure:p.structure.toReversed()})),
    allowedConstructionMaterials:p.allowedConstructionMaterials.toReversed(),cuttableMaterials:p.cuttableMaterials.toReversed(),road:{...p.road,columns:p.road.columns.toReversed()}};
  const s=p.source;
  const reorderedSource={...s,localZone:{lz:s.localZone.lz,lx:s.localZone.lx,zone:{zz:s.localZone.zone.zz,zx:s.localZone.zone.zx,tile:{tz:s.localZone.zone.tile.tz,tx:s.localZone.zone.tile.tx}}},
    chunk:{...s.chunk,key:{cz:s.chunk.key.cz,cy:s.chunk.key.cy,cx:s.chunk.key.cx,seed:s.chunk.key.seed},spec:{voxelSize:s.chunk.spec.voxelSize,sizeZ:s.chunk.spec.sizeZ,sizeY:s.chunk.spec.sizeY,sizeX:s.chunk.spec.sizeX}}};
  assert.equal(await hashWorldCityPreviewSourceV2(reorderedSource),p.expectedSourceHash);
  const second=await previewWorldCityConstructionV2({...reordered,source:reorderedSource});
  assert.equal(first.previewHash,second.previewHash);
  assert.equal(first.finalOccupancyHash,second.finalOccupancyHash);
  const half=await previewWorldCityConstructionV2(await input(source(0.5)));
  assert.equal(half.cutVolumeM3,0.125);assert.equal(half.fillVolumeM3,0.125);
  assert.notEqual(first.sourceHash,half.sourceHash);
  assert.notEqual(first.previewHash,half.previewHash);
});

test("physical negative controls: protected cell, blocked terrain, liquid, unsupported floor and strict cut/fill limits",async()=>{
  const p=await input();
  await assert.rejects(previewWorldCityConstructionV2({...p,maxCutCells:0}),/Cut budget exceeded/);
  await assert.rejects(previewWorldCityConstructionV2({...p,maxFillCells:0}),/Fill budget exceeded/);
  for(const [modify,pattern] of [
    [s=>{s.editableMask[index(s.chunk,1,5,1)]=0;},/Protected or unknown/],
    [s=>put(s.chunk,1,5,1,M.Crystal),/not cuttable/],
    [s=>put(s.chunk,4,7,2,M.Water,-0.5),/Liquid requires/],
    [s=>put(s.chunk,2,2,2,M.Air),/Unsupported foundation terrain/],
    [s=>{for(let y=0;y<s.chunk.spec.sizeY;y++)put(s.chunk,1,y,1,M.Air);},/No dry terrain support/],
    [s=>put(s.chunk,1,8,1,M.Rock,-0.5),/Ambiguous terrain occupancy/],
    [s=>{s.editableMask[index(s.chunk,1,6,1)]=0;},/Protected or unknown/],
  ]){
    const s=source();modify(s);
    const before=new Uint16Array(s.chunk.materials);
    await assert.rejects(previewWorldCityConstructionV2(await input(s)),pattern);
    assert.deepEqual(s.chunk.materials,before);
  }
});

test("layout negative controls: unsupported floating cells, blocked doors, overlapping footprints and disconnected roads",async()=>{
  const p=await input();
  for(const [patch,pattern] of [
    [{plots:[{...p.plots[0],structure:[{x:1,y:10,z:1,materialId:M.Cobble}]}]},/Unsupported structure/],
    [{plots:[{...p.plots[0],structure:[...p.plots[0].structure,{x:3,y:6,z:2,materialId:M.Cobble}]}]},/blocks entry clearance/],
    [{plots:[p.plots[0],{...p.plots[0],id:"overlap"}]},/Overlapping plot/],
    [{road:{...p.road,columns:[{x:4,z:1},{x:4,z:3}]}},/Disconnected road/],
    [{road:{...p.road,columns:[{x:4,z:1},{x:4,z:2},{x:3,z:2}]}},/Road overlaps/],
    [{road:{...p.road,surfaceY:6}},/entry disconnected/],
    [{plots:[{...p.plots[0],minX:0}]},/Invalid plot min/],
    [{plots:[{...p.plots[0],entry:{x:2,z:2}}]},/footprint boundary/],
    [{plots:[{...p.plots[0],structure:[p.plots[0].structure[0],p.plots[0].structure[0]]}]},/Duplicate structure/],
    [{plots:[{...p.plots[0],foundationMaterialId:M.Crystal}]},/Unapproved/],
  ]) await assert.rejects(previewWorldCityConstructionV2({...p,...patch}),pattern);
});

test("fail-closed identity, bounds and source-pin tampering; no preview may cross the slab interior margin",async()=>{
  const s=source(),p=await input(s);
  await assert.rejects(previewWorldCityConstructionV2({...p,schemaVersion:1}),/Invalid city preview schema/);
  await assert.rejects(previewWorldCityConstructionV2({...p,expectedEditRevision:6}),/Stale city source/);
  await assert.rejects(previewWorldCityConstructionV2({...p,expectedAtlasRevision:"other"}),/Stale city source/);
  await assert.rejects(previewWorldCityConstructionV2({...p,expectedSourceHash:"b".repeat(64)}),/City source hash mismatch/);
  put(s.chunk,0,4,0,M.Rock);
  await assert.rejects(previewWorldCityConstructionV2(p),/City source hash mismatch/);
  const wrong=source();wrong.chunk.materials[0]=65535;
  await assert.rejects(hashWorldCityPreviewSourceV2(wrong),/Invalid city occupancy sample/);
  const wrongKey=source();const shifted={...wrongKey,chunk:{...wrongKey.chunk,key:{...wrongKey.chunk.key,cx:0}}};
  await assert.rejects(hashWorldCityPreviewSourceV2(shifted),/ownership mismatch/);
  const margin=await input();
  await assert.rejects(previewWorldCityConstructionV2({...margin,road:{...margin.road,columns:[{x:9,z:2}]}}),/interior column/);
});
