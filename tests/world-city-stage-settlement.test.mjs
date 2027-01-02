import assert from "node:assert/strict";
import test from "node:test";
import {
  prepareWorldCityStageSettlementV2, revalidateWorldCityStageSettlementV2,
  prepareWorldCityStageRollbackV2, revalidateWorldCityStageRollbackV2,
  previewWorldCityConstructionV2, snapshotWorldCityPreviewSourceV2,
  hashWorldCityPreviewSourceV2, hashWorldCityPreviewOccupancyV2, WORLD_CITY_PREVIEW_STAGES,
  VoxelMaterial, materializeVoxelChunk, buildVoxelCollisionMesh, worldPositionToWorldAddress, sha256Hex,
  WORLD_ATLAS_SCHEMA_VERSION,
} from "../dist/index.js";
const M=VoxelMaterial,hash=v=>sha256Hex(new TextEncoder().encode(JSON.stringify(v)));
const index=(chunk,x,y,z)=>x+chunk.spec.sizeX*(z+chunk.spec.sizeZ*y);
function put(source,x,y,z,id,density=id===M.Air?-source.chunk.spec.voxelSize/2:source.chunk.spec.voxelSize/2){
  const i=index(source.chunk,x,y,z);source.chunk.materials[i]=id;source.chunk.density[i]=density;
}
function slab(voxelSize=1,terrainChanges=true){
  const chunk=materializeVoxelChunk({key:{seed:17,cx:9999,cy:0,cz:100},spec:{sizeX:10/voxelSize,sizeY:32/voxelSize,sizeZ:10/voxelSize,voxelSize},climate:"temperate"});
  const source={schemaVersion:2,worldId:"origin-shard",atlasRevision:"fixture-city-v2",localZone:worldPositionToWorldAddress(99995,1005).localZone,
    slabY:0,editRevision:7,chunk,editableMask:new Uint8Array(chunk.density.length).fill(1)};
  for(let x=0;x<chunk.spec.sizeX;x++)for(let z=0;z<chunk.spec.sizeZ;z++)for(let y=0;y<chunk.spec.sizeY;y++)put(source,x,y,z,y<=4?M.Soil:M.Air);
  if(terrainChanges){put(source,1,5,1,M.Rock);put(source,2,4,2,M.Air);}
  return source;
}
function plot(id,minX,maxX,entry){
  const structure=[];
  for(let y=6;y<8;y++)for(let z=1;z<4;z++)for(let x=minX;x<maxX;x++){
    if((x===minX||x===maxX-1||z===1||z===3)&&(x!==entry.x||z!==entry.z))structure.push({x,y,z,materialId:M.Cobble});
  }
  return {id,minX,maxX,minZ:1,maxZ:4,foundationY:5,entry,foundationMaterialId:M.Rock,structure};
}
async function fixture(source=slab()){
  const previewInput={schemaVersion:2,source,expectedAtlasRevision:source.atlasRevision,expectedEditRevision:source.editRevision,
    expectedSourceHash:await hashWorldCityPreviewSourceV2(source),allowedConstructionMaterials:[M.Rock,M.Soil,M.Cobble,M.Road],
    cuttableMaterials:[M.Rock,M.Soil],fillMaterialId:M.Soil,minimumSupportCells:2,clearanceCells:2,maxCutCells:4,maxFillCells:4,
    plots:[plot("west-house",1,4,{x:3,z:2}),plot("east-house",5,8,{x:5,z:2})],
    road:{id:"main-road",surfaceY:5,materialId:M.Road,columns:[1,2,3,4].map(z=>({x:4,z}))}};
  return {previewInput,preview:await previewWorldCityConstructionV2(previewInput),currentSource:source,selectedReceipts:[]};
}
async function stageInput(f,sequence=f.selectedReceipts.length+1,patch={}){
  return {previewInput:f.previewInput,currentSource:f.currentSource,selectedReceipts:f.selectedReceipts,approval:{schemaVersion:2,decision:"approved",
    workOrderId:"order-cinder",approvalId:"approve-"+sequence,stage:WORLD_CITY_PREVIEW_STAGES[sequence-1],
    expectedPreviewHash:f.preview.previewHash,expectedPlanHash:f.preview.planHash,expectedCurrentEditRevision:f.currentSource.editRevision,
    expectedCurrentSourceHash:await hashWorldCityPreviewSourceV2(f.currentSource),
    expectedPreviousReceiptHash:f.selectedReceipts.at(-1)?.receiptHash??null,...patch}};
}
async function select(f){
  const input=await stageInput(f),candidate=await prepareWorldCityStageSettlementV2(input);
  f.selectedReceipts=[...f.selectedReceipts,candidate.receipt];f.currentSource=candidate.source;
  return {input,candidate};
}
async function rollbackInput(f,patch={}){
  const stage=await stageInput(f,1),last=f.selectedReceipts.at(-1);
  const approval={...stage.approval};delete approval.stage;
  return {...stage,approval:{...approval,approvalId:"rollback-approval",rollbackOfReceiptHash:last?.receiptHash??"a".repeat(64),...patch}};
}

test("four exact stage candidates, host replay, revalidation, actual road/collider and immutable inputs",async()=>{
  const f=await fixture(),base=f.currentSource,baseOccupancy=await hashWorldCityPreviewOccupancyV2(base);
  const materialCounts=[],colliderCounts=[],receiptHashes=[];
  for(let i=0;i<4;i++){
    // A host can supply current environmental fields; they are copied, not overwritten
    // by base replay. Physical occupancy/mask and all edit hashes remain exact.
    f.currentSource.chunk.fields[0]=i+0.125;
    const before=await hashWorldCityPreviewSourceV2(f.currentSource);
    const {input,candidate}=await select(f),r=candidate.receipt;
    assert.equal(r.kind,"stage");assert.equal(r.sequence,i+1);assert.equal(r.stage,WORLD_CITY_PREVIEW_STAGES[i]);
    assert.equal(r.beforeEditRevision,7+i);assert.equal(r.afterEditRevision,8+i);
    assert.equal(r.beforeSourceHash,before);assert.equal(r.afterSourceHash,await hashWorldCityPreviewSourceV2(f.currentSource));
    assert.equal(r.cellChanges.length,[2,18,28,4][i]);assert.equal(r.afterOccupancyHash,f.preview.stages[i].occupancyHash);
    assert.equal(r.afterCollisionHash,await hash(buildVoxelCollisionMesh(candidate.source.chunk)));
    assert.equal(candidate.source.chunk.fields[0],i+0.125);assert.notEqual(candidate.source.chunk.fields,input.currentSource.chunk.fields);
    assert.equal(await hashWorldCityPreviewSourceV2(input.currentSource),before);
    const {receiptHash,...payload}=r;assert.equal(receiptHash,await hash(payload));
    assert.equal(r.previousReceiptHash,receiptHashes.at(-1)??null);receiptHashes.push(receiptHash);
    materialCounts.push([r.removed,r.installed]);colliderCounts.push(candidate.collision.solidVoxelCount);
    const repeat=await prepareWorldCityStageSettlementV2(input);assert.deepEqual(repeat.receipt,r);
    assert.deepEqual((await revalidateWorldCityStageSettlementV2(input,structuredClone(r))).receipt,r);
    await assert.rejects(prepareWorldCityStageSettlementV2({...input,currentSource:f.currentSource}),/Stale city stage current revision/);
  }
  assert.deepEqual(colliderCounts,[500,518,546,550]);
  assert.deepEqual(receiptHashes,[
    "9e1b2f1a463e4e21e9b7a6342dcf6729b32a43a089b4859f6f05702bf453b56b",
    "ba905f485a77535883f11d2b7f8943733725c442f423f797557b34573c633641",
    "8438c3f821e5d647cbda2c6b0f1fbeb9e0bf6932a9769c310ca45930e21409a2",
    "686d69583aac8d57fadfdeb224f8df34f40da2b6271721f417dafa6e33bd37f2",
  ]);
  assert.deepEqual(materialCounts,[
    [[{materialId:M.Rock,cells:1,volumeM3:1}],[{materialId:M.Soil,cells:1,volumeM3:1}]],
    [[],[{materialId:M.Rock,cells:18,volumeM3:18}]],
    [[],[{materialId:M.Cobble,cells:28,volumeM3:28}]],
    [[],[{materialId:M.Road,cells:4,volumeM3:4}]],
  ]);
  assert.equal(await hashWorldCityPreviewOccupancyV2(base),baseOccupancy);
  assert.equal(await hashWorldCityPreviewOccupancyV2(f.currentSource),f.preview.finalOccupancyHash);
  assert.equal(f.selectedReceipts.at(-1).afterCollisionHash,f.preview.collisionHash);
  assert.equal(f.preview.finalOccupancyHash,"94acfcb663b1847687d20c6ff539302af0c6aa6a449290594e08a677c5e0e223");
  assert.equal(f.preview.collisionHash,"3c9698e65bf4af83be2eec967289f94401b9917afddaf5fc1ea36418a106cac0");
  assert.equal(f.currentSource.chunk.materials[index(f.currentSource.chunk,4,5,2)],M.Road);
  for(let y=6;y<=7;y++)for(const x of [3,4,5])assert.equal(f.currentSource.chunk.materials[index(f.currentSource.chunk,x,y,2)],M.Air);
  assert.equal(WORLD_ATLAS_SCHEMA_VERSION,1);
});

test("explicit latest-stage inverse advances revision and reconstructs exact pre-stage collision, no history erasure",async()=>{
  const f=await fixture();
  for(let i=0;i<4;i++)await select(f);
  const selected=f.selectedReceipts.at(-1),before=await hashWorldCityPreviewSourceV2(f.currentSource);
  const input=await rollbackInput(f),rollback=await prepareWorldCityStageRollbackV2(input),r=rollback.receipt;
  assert.equal(r.kind,"rollback");assert.equal(r.stage,"finish");assert.equal(r.sequence,4);
  assert.equal(r.beforeEditRevision,11);assert.equal(r.afterEditRevision,12);
  assert.equal(r.previousReceiptHash,selected.receiptHash);assert.equal(r.rollbackOfReceiptHash,selected.receiptHash);
  assert.equal(r.afterOccupancyHash,selected.beforeOccupancyHash);assert.equal(r.afterCollisionHash,selected.beforeCollisionHash);
  assert.equal(r.receiptHash,"61c98447abb9741fd47df57cdb4c6eb408ef2c3bf54813fe5ad748aaabaa6d12");
  assert.equal(r.afterCollisionHash,"9d2b5a3a3734dee5615a19a686e8a91a1cd6796f08e732bcef07849a8e63637d");
  assert.equal(rollback.collision.solidVoxelCount,546);assert.equal(rollback.source.chunk.materials[index(rollback.source.chunk,4,5,2)],M.Air);
  assert.deepEqual(r.removed,[{materialId:M.Road,cells:4,volumeM3:4}]);assert.deepEqual(r.installed,[]);
  assert.equal(await hashWorldCityPreviewSourceV2(f.currentSource),before);
  assert.deepEqual((await revalidateWorldCityStageRollbackV2(input,structuredClone(r))).receipt,r);
  await assert.rejects(revalidateWorldCityStageRollbackV2(input,{...r,afterCollisionHash:"0".repeat(64)}),/receipt mismatch/);
  await assert.rejects(prepareWorldCityStageRollbackV2({...input,currentSource:rollback.source}),/Stale city stage current revision/);
  await assert.rejects(prepareWorldCityStageRollbackV2(await rollbackInput(f,{rollbackOfReceiptHash:f.selectedReceipts[0].receiptHash})),/currently selected stage/);
  await assert.rejects(prepareWorldCityStageRollbackV2(await rollbackInput(f,{decision:"cancelled"})),/approved host decision/);
  await assert.rejects(prepareWorldCityStageRollbackV2({...input,selectedReceipts:[]}),/requires selected stage/);
  await assert.rejects(prepareWorldCityStageRollbackV2({...input,approval:{...input.approval,rollbackOfReceiptHash:"invalid"}}),/rollback receipt hash/);
  // An old selected advance cannot continue after a compensating revision:
  // the host must replan against the new physical source rather than rewinding.
  const oldTip={...f,selectedReceipts:f.selectedReceipts.slice(0,3),currentSource:rollback.source};
  await assert.rejects(prepareWorldCityStageSettlementV2(await stageInput(oldTip)),/Stale city stage current revision/);
});

test("reject denied, invalid, stale, foreign, unselected and unsupported physical stages",async()=>{
  const f=await fixture(),first=(await select(f)).candidate.receipt,input=await stageInput(f);
  const bad=(patch)=>prepareWorldCityStageSettlementV2({...input,approval:{...input.approval,...patch}});
  for(const [patch,pattern] of [
    [{decision:"denied"},/approved host decision/],[{decision:"cancelled"},/approved host decision/],[{schemaVersion:1},/approved host decision/],
    [{stage:"unknown"},/Invalid city settlement stage/],[{stage:"finish"},/selected chain length/],
    [{workOrderId:"other"},/receipt mismatch/],[{workOrderId:"invalid space"},/work order ID/],
    [{approvalId:"approve-1"},/Duplicate city stage approval identity/],[{approvalId:"!"},/approval ID/],
    [{expectedCurrentEditRevision:-1},/settlement revision/],[{expectedCurrentEditRevision:7},/Stale city stage current revision/],
    [{expectedCurrentSourceHash:"a".repeat(64)},/Stale city stage current source hash/],
    [{expectedCurrentSourceHash:"!"},/current source hash/],[{expectedPreviousReceiptHash:"b".repeat(64)},/prior receipt mismatch/],
    [{expectedPreviousReceiptHash:"!"},/previous receipt hash/],[{expectedPreviewHash:"c".repeat(64)},/approval preview mismatch/],
    [{expectedPlanHash:"d".repeat(64)},/approval preview mismatch/],[{expectedPlanHash:"!"},/plan hash/],
    [{expectedPreviewHash:"!"},/preview hash/],
  ])await assert.rejects(bad(patch),pattern);
  await assert.rejects(prepareWorldCityStageSettlementV2({...input,selectedReceipts:[{...first,cellChanges:[]}]}),/receipt mismatch/);
  await assert.rejects(prepareWorldCityStageSettlementV2({...input,selectedReceipts:[{...first,approvalId:"invalid space"}]}),/selected approval ID/);
  await assert.rejects(prepareWorldCityStageSettlementV2({...input,selectedReceipts:[null]}),/selected approval ID/);
  await assert.rejects(prepareWorldCityStageSettlementV2({...input,selectedReceipts:[{...first,afterCollisionHash:"c".repeat(64)}]}),/receipt mismatch/);
  await assert.rejects(prepareWorldCityStageSettlementV2({...input,selectedReceipts:[{...first,extra:"tampered"}]}),/receipt mismatch/);
  const reordered={...first,cellChanges:first.cellChanges.toReversed()};
  await assert.rejects(prepareWorldCityStageSettlementV2({...input,selectedReceipts:[reordered]}),/receipt mismatch/);
  for(const modify of [
    s=>put(s,0,4,0,M.Rock), // unrelated cell, even if a trusted new hash is supplied
    s=>{s.editableMask[index(s.chunk,1,5,1)]=0;},
    s=>{s.chunk.density[0]=0.125;},
  ]){
    const current=snapshotWorldCityPreviewSourceV2(f.currentSource);modify(current);
    await assert.rejects(prepareWorldCityStageSettlementV2({...input,currentSource:current,approval:{...input.approval,expectedCurrentSourceHash:await hashWorldCityPreviewSourceV2(current)}}),/differs from selected physical replay/);
  }
  const foreign={...f.currentSource,atlasRevision:"foreign-atlas"};
  await assert.rejects(prepareWorldCityStageSettlementV2({...input,currentSource:foreign,approval:{...input.approval,expectedCurrentSourceHash:await hashWorldCityPreviewSourceV2(foreign)}}),/differs from selected physical replay/);
  await assert.rejects(prepareWorldCityStageSettlementV2({...input,previewInput:{...input.previewInput,maxCutCells:0}}),/Cut budget exceeded/);
  const unsupported={...input.previewInput,plots:[{...input.previewInput.plots[0],structure:[{x:1,y:10,z:1,materialId:M.Cobble}]}]};
  await assert.rejects(prepareWorldCityStageSettlementV2({...input,previewInput:unsupported}),/Unsupported structure/);
  const legitimate=await prepareWorldCityStageSettlementV2(input);
  for(const receipt of [null,[],{...legitimate.receipt,afterSourceHash:"e".repeat(64)},
    {...legitimate.receipt,cellChanges:[null,...legitimate.receipt.cellChanges.slice(1)]},
    {...legitimate.receipt,removed:"wrong"},
  ])await assert.rejects(revalidateWorldCityStageSettlementV2(input,receipt),/receipt mismatch/);
});

test("half-metre volume, untouched fields and empty approved earthwork remain deterministic",async()=>{
  const f=await fixture(slab(0.5));
  const first=(await select(f)).candidate.receipt;
  assert.equal(first.removed[0].volumeM3,0.125);assert.equal(first.installed[0].volumeM3,0.125);
  const inverse=await prepareWorldCityStageRollbackV2(await rollbackInput(f));
  assert.equal(inverse.receipt.afterOccupancyHash,first.beforeOccupancyHash);
  assert.deepEqual(inverse.receipt.installed,first.removed);
  assert.deepEqual(inverse.receipt.removed,first.installed);
  const empty=await fixture(slab(1,false)),candidate=(await select(empty)).candidate;
  assert.equal(candidate.receipt.cellChanges.length,0);assert.deepEqual(candidate.receipt.installed,[]);
  assert.equal(candidate.receipt.beforeOccupancyHash,candidate.receipt.afterOccupancyHash);
  assert.equal(candidate.receipt.beforeCollisionHash,candidate.receipt.afterCollisionHash);
  assert.notEqual(candidate.receipt.beforeSourceHash,candidate.receipt.afterSourceHash);
  const overflow={...empty.previewInput.source,editRevision:Number.MAX_SAFE_INTEGER};
  const tooHigh=await fixture(overflow);
  await assert.rejects(prepareWorldCityStageSettlementV2(await stageInput(tooHigh)),/settlement revision/);
});
