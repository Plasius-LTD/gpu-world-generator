import assert from "node:assert/strict";
import test from "node:test";
import {
  previewWorldCavePhysicalMaterializationV2, WORLD_CAVE_PHYSICAL_PREVIEW_SCHEMA_VERSION, bakeWorldSubterraneanIndexV2,
  hashWorldCityPreviewSourceV2, materializeVoxelChunk, buildVoxelCollisionMesh, VoxelMaterial, worldPositionToWorldAddress, sha256Hex,
  previewWorldCityConstructionV2, WORLD_ATLAS_SCHEMA_VERSION,
} from "../dist/index.js";
const M=VoxelMaterial,revision="fixture-cave-v2";
const index=(chunk,x,y,z)=>x+chunk.spec.sizeX*(z+chunk.spec.sizeZ*y);
const geo=(x,z,y,patch={})=>({address:{x,z,y},surfaceElevationM:0,bedrock:"limestone",faultPermille:0,karstPermille:800,volcanicPermille:0,
  waterTableElevationM:null,supportPermille:700,depositMaterialIds:[5],...patch});
async function graph(wet=false){
  return bakeWorldSubterraneanIndexV2({schemaVersion:2,worldId:"origin-shard",atlasRevision:revision,generatorVersion:"0.2.0",geologySeed:7,geologyHash:"a".repeat(64),
    minimumFormationPermille:600,minimumSupportPermille:500,cells:[geo(9999,100,247),geo(0,100,247,{supportPermille:200,...(wet?{waterTableElevationM:0}:{})}),geo(0,100,248)]});
}
function source(cx,cy,cz,v=1){
  const localZone=worldPositionToWorldAddress(cx*10+5,cz*10+5).localZone;
  const chunk=materializeVoxelChunk({key:{seed:42,cx,cy,cz},spec:{sizeX:10/v,sizeY:32/v,sizeZ:10/v,voxelSize:v},climate:"underground"});
  chunk.density.fill(v/2);chunk.materials.fill(M.Rock);
  return {schemaVersion:2,worldId:"origin-shard",atlasRevision:revision,editRevision:3,localZone,slabY:cy,chunk,
    editableMask:new Uint8Array(chunk.density.length).fill(1)};
}
async function evidence(source){return {source,expectedEditRevision:source.editRevision,expectedSourceHash:await hashWorldCityPreviewSourceV2(source)};}
async function request(v=1,sources=[source(9999,-2,100,v),source(0,-2,100,v),source(0,-1,100,v)]){
  const index=await graph();
  return {schemaVersion:2,atlasRevision:revision,index,expectedIndexHash:index.contentHash,sources:await Promise.all(sources.map(evidence)),
    selectedNodeIds:index.nodes.map(n=>n.id),roomWidthCells:4/v,roomHeightCells:2/v,passageWidthCells:2/v,passageHeightCells:2/v,
    cuttableMaterials:[M.Rock,M.Soil],supportMaterials:[M.Cobble,M.Rock],
    supports:[{nodeId:"cave-0-100-247",offsetX:-2/v,offsetZ:-2/v,materialId:M.Cobble}],
    maxCarvedCells:2000,maxCutCells:2000,maxSupportCells:16,maxColliderFaces:20000};
}
const hash=v=>sha256Hex(new TextEncoder().encode(JSON.stringify(v)));
const find=(preview,id)=>preview.slabs.find(s=>s.slabId===id);
const material=(slab,x,y,z)=>slab.chunk.materials[index(slab.chunk,x,y,z)];

test("physical three-slab cave graph: wrapped X and signed vertical passage, actual support contacts and stitched collider faces",async()=>{
  const p=await request();
  const base=p.sources.map(s=>({materials:new Uint16Array(s.source.chunk.materials),density:new Float32Array(s.source.chunk.density)}));
  const result=await previewWorldCavePhysicalMaterializationV2(p);
  assert.equal(result.schemaVersion,WORLD_CAVE_PHYSICAL_PREVIEW_SCHEMA_VERSION);
  assert.equal(result.slabs.length,3);assert.equal(result.selectedNodeIds.length,3);assert.equal(result.selectedEdgeIds.length,2);
  const west=find(result,"9999:-2:100"),east=find(result,"0:-2:100"),upper=find(result,"0:-1:100");
  // Shared X face: the real corridor traverses the canonical wrapped east/west boundary.
  assert.equal(material(west,9,29,4),M.Air);
  assert.equal(material(east,0,29,4),M.Air);
  assert.equal(material(west,9,29,2),M.Rock);
  assert.equal(material(east,0,29,2),M.Rock);
  // Shared signed slab face: connected vertical opening, without deleting adjacent stone.
  assert.equal(material(east,4,31,4),M.Air);
  assert.equal(material(upper,4,0,4),M.Air);
  assert.equal(material(east,2,31,2),M.Rock);
  assert.equal(material(upper,2,0,2),M.Rock);
  // Authored support is real solid, rooted in existing floor/ceiling.
  assert.equal(material(east,3,29,3),M.Cobble);
  assert.equal(material(east,3,30,3),M.Cobble);
  assert.equal(material(east,3,28,3),M.Rock);
  assert.equal(material(east,3,31,3),M.Rock);
  assert.equal(result.supportCells,2);
  assert.equal(result.cutCells,128);
  assert.equal(result.carvedAirCells,126);
  assert.equal(result.cutCells-result.supportCells,result.carvedAirCells);
  assert.equal(result.cutVolumeM3,result.cutCells);
  assert.equal(result.collisionFaceCount,result.slabs.reduce((n,s)=>n+s.collision.exposedFaceCount,0));
  assert.ok(buildVoxelCollisionMesh(west.chunk).exposedFaceCount>west.collision.exposedFaceCount);
  assert.ok(buildVoxelCollisionMesh(east.chunk).exposedFaceCount>east.collision.exposedFaceCount);
  assert.ok(buildVoxelCollisionMesh(upper.chunk).exposedFaceCount>upper.collision.exposedFaceCount);
  // No outward X collider face remains at the stitched loaded seam.
  for(let i=0;i<west.collision.positions.length;i+=3){
    assert.ok(!(west.collision.positions[i]===100000&&west.collision.normals[i]===1));
  }
  for(let i=0;i<east.collision.positions.length;i+=3){
    assert.ok(!(east.collision.positions[i]===0&&east.collision.normals[i]===-1));
  }
  for(let i=0;i<east.collision.positions.length;i+=3){
    assert.ok(!(east.collision.positions[i+1]===-32&&east.collision.normals[i+1]===1));
  }
  for(const [i,s] of p.sources.entries()){
    assert.deepEqual(s.source.chunk.materials,base[i].materials);
    assert.deepEqual(s.source.chunk.density,base[i].density);
    const slab=result.slabs.find(r=>r.sourceHash===s.expectedSourceHash);
    const d=new Float32Array(base[i].density),m=new Uint16Array(base[i].materials);
    for(const c of slab.changes){
      const off=index(slab.chunk,c.x,c.y,c.z);
      assert.equal(d[off],c.beforeDensity);assert.equal(m[off],c.beforeMaterialId);
      d[off]=c.afterDensity;m[off]=c.afterMaterialId;
    }
    assert.deepEqual(d,slab.chunk.density);assert.deepEqual(m,slab.chunk.materials);
    assert.equal(slab.collisionHash,await hash(slab.collision));
  }
  assert.equal(WORLD_ATLAS_SCHEMA_VERSION,1);
  assert.equal(typeof previewWorldCityConstructionV2,"function");
});

test("canonical reordered replay and finer half-metre materialization",async()=>{
  const p=await request(),first=await previewWorldCavePhysicalMaterializationV2(p);
  const second=await previewWorldCavePhysicalMaterializationV2({...p,sources:p.sources.toReversed(),selectedNodeIds:p.selectedNodeIds.toReversed(),
    supportMaterials:p.supportMaterials.toReversed(),cuttableMaterials:p.cuttableMaterials.toReversed()});
  assert.equal(first.previewHash,second.previewHash);
  assert.deepEqual(first.slabs.map(s=>s.occupancyHash),second.slabs.map(s=>s.occupancyHash));
  const half=await previewWorldCavePhysicalMaterializationV2(await request(0.5));
  assert.equal(half.voxelSize,0.5);
  assert.equal(half.cutVolumeM3,half.cutCells*0.125);
  assert.equal(half.supportCells,4);
  assert.notEqual(first.previewHash,half.previewHash);
});

test("dry protected/unknown/source controls, uncuttable material, missing physical contacts",async()=>{
  const modifications=[
    [s=>{s.editableMask[index(s.chunk,4,29,4)]=0;},/Protected or unknown/],
    [s=>{const i=index(s.chunk,4,29,4);s.chunk.materials[i]=M.Water;s.chunk.density[i]=-0.5;},/Liquid adjacency|Liquid cave cell/],
    [s=>{s.chunk.materials[index(s.chunk,4,29,4)]=M.Crystal;},/not cuttable/],
    [s=>{s.chunk.density[index(s.chunk,4,29,4)]=-0.5;},/Ambiguous cave occupancy/],
    [s=>{const i=index(s.chunk,3,28,3);s.chunk.materials[i]=M.Air;s.chunk.density[i]=-0.5;},/lacks known floor or ceiling/],
    [s=>{s.editableMask[index(s.chunk,3,28,3)]=0;},/lacks known floor or ceiling/],
    [s=>{const i=index(s.chunk,2,29,3);s.chunk.materials[i]=M.Water;s.chunk.density[i]=-0.5;},/Liquid adjacency/],
  ];
  for(const [modify,pattern] of modifications){
    const s=source(0,-2,100);modify(s);
    const before=new Uint16Array(s.chunk.materials);
    await assert.rejects(previewWorldCavePhysicalMaterializationV2(await request(1,[source(9999,-2,100),s,source(0,-1,100)])),pattern);
    assert.deepEqual(s.chunk.materials,before);
  }
  const p=await request();
  const wetGraph=await graph(true);
  await assert.rejects(previewWorldCavePhysicalMaterializationV2({...p,index:wetGraph,expectedIndexHash:wetGraph.contentHash}),/authoritative groundwater/);
  await assert.rejects(previewWorldCavePhysicalMaterializationV2({...p,sources:p.sources.slice(1)}),/Missing loaded cave/);
  const tampered=structuredClone(p);tampered.sources[1].source.chunk.materials[0]=M.Crystal;
  await assert.rejects(previewWorldCavePhysicalMaterializationV2(tampered),/source hash mismatch/);
});

test("fail closed on graph pins, selected topology, unsupported or blocked support, budgets and duplicate slabs",async()=>{
  const p=await request();
  for(const [patch,pattern] of [
    [{schemaVersion:1},/Invalid cave physical preview schema/],
    [{atlasRevision:"other"},/graph identity mismatch/],
    [{expectedIndexHash:"b".repeat(64)},/graph identity mismatch/],
    [{selectedNodeIds:["cave-0-100-248","cave-9999-100-247"]},/disconnected/],
    [{selectedNodeIds:["unknown"]},/Unknown selected/],
    [{selectedNodeIds:[p.selectedNodeIds[0],p.selectedNodeIds[0]]},/Duplicate selected/],
    [{supports:[]},/Required cave support missing/],
    [{supports:[{...p.supports[0],offsetX:0,offsetZ:0}]},/blocks connected passage|blocks centre/],
    [{supports:[{...p.supports[0],materialId:M.Crystal}]},/Unapproved cave support/],
    [{supports:[p.supports[0],p.supports[0]]},/Duplicate or uncarved/],
    [{maxCarvedCells:1,maxCutCells:1,maxSupportCells:1},/carve budget exceeded/],
    [{maxCutCells:1},/cut budget exceeded/],
    [{maxSupportCells:1},/support budget exceeded/],
    [{maxColliderFaces:1},/collider face budget exceeded/],
    [{sources:[p.sources[0],p.sources[0]]},/Duplicate loaded/],
    [{sources:p.sources.map((s,i)=>i===0?{...s,expectedEditRevision:2}:s)},/slab revision mismatch/],
  ])await assert.rejects(previewWorldCavePhysicalMaterializationV2({...p,...patch}),pattern);
  const oversized=structuredClone(p);oversized.sources[0].source.chunk.density=new Float32Array(25_601);
  await assert.rejects(previewWorldCavePhysicalMaterializationV2(oversized),/Invalid cave source bounds/);
  const mixed=[p.sources[0],await evidence(source(0,-2,100,0.5)),p.sources[2]];
  await assert.rejects(previewWorldCavePhysicalMaterializationV2({...p,sources:mixed}),/Mixed cave slab resolutions/);
  const graphTampered=structuredClone(p.index);graphTampered.nodes[0].requiresSupport=false;
  await assert.rejects(previewWorldCavePhysicalMaterializationV2({...p,index:graphTampered}),/graph checksum mismatch/);
});
