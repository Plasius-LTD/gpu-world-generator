import assert from "node:assert/strict";
import test from "node:test";
import {
  bakeWorldSubterraneanIndexV2, WORLD_SUBTERRANEAN_SCHEMA_VERSION,
  MAX_WORLD_SUBTERRANEAN_CELLS, ORIGIN_SHARD_ATLAS_SPEC,
  WORLD_ATLAS_SCHEMA_VERSION, worldPositionToWorldAddress, sha256Hex,
} from "../dist/index.js";

const geo = (x, z, y, patch = {}) => ({
  address: {x, z, y}, surfaceElevationM: 0, bedrock: "limestone",
  faultPermille: 0, karstPermille: 800, volcanicPermille: 0,
  waterTableElevationM: null, supportPermille: 700, depositMaterialIds: [14, 3],
  ...patch,
});
const request = (cells, patch = {}) => ({
  schemaVersion: 2, worldId: "origin-shard", atlasRevision: "fixture-atlas-v2",
  generatorVersion: "0.2.0", geologySeed: 123, geologyHash: "a".repeat(64),
  minimumFormationPermille: 600, minimumSupportPermille: 500, cells, ...patch,
});
const bake = (cells, patch) => bakeWorldSubterraneanIndexV2(request(cells, patch));
const id = (x,z,y) => `cave-${x}-${z}-${y}`;

test("sparse cave topology derives from geology; entrances, passages, support, sealed pockets and deposits", async () => {
  const cells = [
    geo(10, 20, 255), geo(10, 20, 254, {supportPermille: 200}),
    geo(11, 20, 254, {bedrock: "granite", faultPermille: 700, karstPermille: 0}),
    geo(12, 20, 254, {bedrock: "basalt", volcanicPermille: 650, karstPermille: 0}),
    geo(13, 20, 254, {bedrock: "granite"}), // limestone-only karst fails
    geo(20, 20, 254), // sealed pocket
    geo(10, 20, 256), // above terrain, no excavation
    geo(30, 30, 254, {bedrock: "granite", waterTableElevationM: 0}), // groundwater alone insufficient
    geo(31, 30, 254, {karstPermille: 550, waterTableElevationM: 0}), // groundwater can enhance existing karst
  ];
  const result = await bake(cells);
  assert.equal(result.nodes.length, 6);
  assert.equal(result.edges.length, 3);
  assert.equal(result.components.length, 3);
  const entrance = result.nodes.find(n => n.id === id(10,20,255));
  const passage = result.nodes.find(n => n.id === id(10,20,254));
  assert.equal(entrance.kind, "entrance");
  assert.equal(passage.kind, "passage");
  assert.equal(passage.slabY, -1);
  assert.equal(passage.requiresSupport, true);
  assert.equal(entrance.requiresSupport, false);
  assert.deepEqual(entrance.depositMaterialIds, [3, 14]);
  assert.deepEqual(passage.owner, worldPositionToWorldAddress(105,205).localZone);
  assert.equal(result.components.find(c=>c.nodeIds.includes(entrance.id)).sealedInSample, false);
  assert.equal(result.components.find(c=>c.nodeIds.includes(id(20,20,254))).sealedInSample, true);
  assert.equal(result.nodes.find(n=>n.id===id(31,30,254)).formationPermille,687);
  assert.ok(Object.isFrozen(result.nodes[0].owner.zone.tile));
  assert.ok(Object.isFrozen(result.components[0].nodeIds));
});

test("wrapped seam and tile/slab ownership; no pole wrap or diagonal links", async () => {
  const result = await bake([
    geo(9999, 0, 247, {surfaceElevationM: 100}),
    geo(0, 0, 247), geo(0, 0, 248), geo(0, 4999, 247),
    geo(1, 1, 247), geo(99, 100, 247), geo(100, 100, 247),
  ]);
  assert.equal(result.edges.length,3);
  const seam = result.edges.find(e=>e.crossesWrappedSeam);
  assert.ok(seam);
  assert.deepEqual(seam.ownerTile,{tx:0,tz:0});
  assert.deepEqual(new Set([seam.fromNodeId,seam.toNodeId]),new Set([id(9999,0,247),id(0,0,247)]));
  assert.equal(result.nodes.find(n=>n.id===id(0,0,247)).slabY,-2);
  assert.equal(result.nodes.find(n=>n.id===id(0,0,248)).slabY,-1);
  assert.equal(result.components.find(c=>c.nodeIds.includes(id(0,4999,247))).nodeIds.length,1);
  assert.equal(result.components.find(c=>c.nodeIds.includes(id(1,1,247))).nodeIds.length,1);
  const tileEdge=result.edges.find(e=>[e.fromNodeId,e.toNodeId].includes(id(99,100,247)));
  assert.ok(tileEdge);
  assert.equal(tileEdge.crossesWrappedSeam,false);
  assert.equal(tileEdge.ownerTile.tx,1); // lexical endpoint cave-100 precedes cave-99
  const tile0 = result.tiles.find(t=>t.tile.tx===0 && t.tile.tz===0);
  const tile99 = result.tiles.find(t=>t.tile.tx===99 && t.tile.tz===0);
  assert.ok(tile0.ownedEdgeIds.includes(seam.id));
  assert.equal(tile99.ownedEdgeIds.includes(seam.id),false);
  assert.deepEqual(tile0.crossTileEdgeIds,[seam.id]);
  assert.deepEqual(tile99.crossTileEdgeIds,[seam.id]);
  assert.deepEqual(tile0.referencedNodeIds,[id(9999,0,247)]);
  assert.deepEqual(tile99.referencedNodeIds,[id(0,0,247)]);
  assert.equal(result.tiles.flatMap(t=>t.ownedEdgeIds).length,result.edges.length);
});

test("groundwater edges flow only down explicit head, and pools retain potential metadata without invented stock", async () => {
  const result = await bake([
    geo(5,5,250,{waterTableElevationM:0}), geo(6,5,250,{waterTableElevationM:-10}),
    geo(7,5,250,{waterTableElevationM:-10}), geo(8,5,250),
    geo(9,5,250,{waterTableElevationM:-30}),
  ]);
  assert.equal(result.edges.filter(e=>e.waterFromNodeId!==null).length,1);
  const flow = result.edges.find(e=>e.waterFromNodeId!==null);
  assert.equal(flow.waterFromNodeId,id(5,5,250));
  assert.equal(flow.waterToNodeId,id(6,5,250));
  assert.equal(result.nodes.find(n=>n.id===id(5,5,250)).chaosPooling,false);
  assert.equal(result.nodes.find(n=>n.id===id(6,5,250)).chaosPooling,true);
  assert.equal(result.nodes.find(n=>n.id===id(7,5,250)).chaosPooling,true);
  assert.equal(result.nodes.find(n=>n.id===id(8,5,250)).chaosPooling,false);
  assert.equal(result.nodes.find(n=>n.id===id(9,5,250)).waterHeadM,null);
});

test("canonical input/order and content hashes, repeatability, custom source/seed provenance and unchanged v1", async () => {
  const cells = [geo(4,4,250),geo(5,4,250),geo(4,4,251)];
  const original = structuredClone(cells);
  const first = await bake(cells);
  assert.deepEqual(cells,original);
  const reversed = await bake(cells.toReversed().map(c=>({...c,depositMaterialIds:[3,14]})));
  assert.deepEqual(first,reversed);
  const {contentHash,...payload} = first;
  assert.equal(contentHash, await sha256Hex(new TextEncoder().encode(JSON.stringify(payload))));
  const seeded = await bake(cells,{geologySeed:234});
  assert.notEqual(seeded.contentHash,contentHash);
  assert.deepEqual(seeded.nodes, first.nodes); // seed identifies upstream samples; this does not invent geology
  const changed = await bake([geo(4,4,250),geo(5,4,250),geo(4,4,251,{supportPermille:200})]);
  assert.notEqual(changed.inputHash, first.inputHash);
  assert.notEqual(changed.contentHash, contentHash);
  assert.equal(WORLD_ATLAS_SCHEMA_VERSION,1);
  assert.equal(WORLD_SUBTERRANEAN_SCHEMA_VERSION,2);
  assert.equal(ORIGIN_SHARD_ATLAS_SPEC.schemaVersion,1);
});

test("fail closed for malformed identity, thresholds, geological input and duplicate ownership", async () => {
  const good = geo(0,0,0);
  for (const patch of [
    {schemaVersion:1},{worldId:"other"},{atlasRevision:""},{generatorVersion:"?"},{geologyHash:"?"},{geologySeed:-1},
    {minimumFormationPermille:0},{minimumSupportPermille:1001},
  ]) await assert.rejects(bake([good],patch), /Invalid|Unsupported/);
  for (const cells of [
    [], null, Array(MAX_WORLD_SUBTERRANEAN_CELLS+1).fill(good), [null],
    [good,good], [geo(-1,0,0)], [geo(10000,0,0)], [geo(0,5000,0)], [geo(0,0,896)],
    [geo(0,0,0,{bedrock:"unknown"})], [geo(0,0,0,{faultPermille:1001})],
    [geo(0,0,0,{waterTableElevationM:10000})], [geo(0,0,0,{surfaceElevationM:NaN})],
    [geo(0,0,0,{depositMaterialIds:[3,3]})],[geo(0,0,0,{depositMaterialIds:[0]})],
    [geo(0,0,0,{depositMaterialIds:Array.from({length:33},(_,i)=>i+1)})],
  ]) await assert.rejects(bake(cells),/Invalid|Duplicate|Too many/);
  const empty = await bake([geo(0,0,256)]);
  assert.deepEqual(empty.nodes,[]);
  assert.deepEqual(empty.components,[]);
  assert.deepEqual(empty.tiles,[]);
});

test("bounded stress: 16,384 samples, deterministic component and exact face-edge count", async () => {
  const cells = Array.from({length:MAX_WORLD_SUBTERRANEAN_CELLS},(_,i)=>geo(i%128,Math.floor(i/128),250));
  const first=await bake(cells);
  const second=await bake(cells.toReversed());
  assert.equal(first.nodes.length,MAX_WORLD_SUBTERRANEAN_CELLS);
  assert.equal(first.edges.length,2*128*127);
  assert.equal(first.components.length,1);
  assert.equal(first.components[0].sealedInSample,true);
  assert.equal(first.contentHash,second.contentHash);
});
