import assert from "node:assert/strict";
import test from "node:test";
import {
  bakeWorldRegionalCivilIndexV2, WORLD_CULTURE_IDS, WORLD_CULTURE_PROFILE_SCHEMA_VERSION,
  WORLD_REGIONAL_CIVIL_SCHEMA_VERSION, MAX_WORLD_REGIONAL_CELLS, WORLD_ATLAS_SCHEMA_VERSION,
  bakeWorldSubterraneanIndexV2, advanceWorldNaturalEpoch, sha256Hex, worldPositionToWorldAddress,
} from "../dist/index.js";

const affinity = (patch={})=>({mountain:0,gentleness:0,climate:0,fertility:0,water:0,cave:0,trade:0,resource:0,...patch});
const profile = (id,patch={})=>({
  schemaVersion:1,id,compatibleFrontierCultures:[],affinityWeights:affinity({gentleness:100}),
  minimumSuitabilityPermille:400,settlementQuota:1,maximumDiasporaPermille:0,
  layoutProfileId:`layout-${id}`,orientationProfileId:`orientation-${id}`,defenceProfileId:`defence-${id}`,
  styleProfileIds:["style-b","style-a"],structureKitIds:["kit-b","kit-a"],materialProfileIds:[23,3],...patch,
});
const terrain=(x,z,coreCultureId,patch={})=>({
  address:{x,z}, coreCultureId, affinities:affinity({gentleness:700}),waterKind:"land",
  settlementAllowed:true,roadAccess:"land",roadNetworkId:"network-a",...patch,
});
const profiles = (patches={})=>WORLD_CULTURE_IDS.map(id=>profile(id,patches[id]));
const cells = ()=>WORLD_CULTURE_IDS.map((id,i)=>terrain(i,10,id));
const request=(p,c,patch={})=>({schemaVersion:2,worldId:"origin-shard",atlasRevision:"fixture-v2",generatorVersion:"0.2.0",
  terrainHash:"b".repeat(64),profiles:p,cells:c,...patch});
const bake=(p,c,patch)=>bakeWorldRegionalCivilIndexV2(request(p,c,patch));
const key=(x,z)=>`zone-${x}-${z}`;

test("authored eleven cultures, Dwarf/Merfolk/Human terrain-affinity selection and connected road routes",async()=>{
  const p=profiles({
    dwarf:{affinityWeights:affinity({mountain:70,cave:30})},
    merfolk:{affinityWeights:affinity({water:100})},
    human:{affinityWeights:affinity({fertility:60,trade:40})},
  });
  const c=cells();
  c[1]=terrain(1,10,"dwarf",{affinities:affinity({mountain:300,cave:300})});
  c.push(terrain(1,11,"dwarf",{affinities:affinity({mountain:950,cave:900})}));
  c[4]=terrain(4,10,"merfolk",{affinities:affinity({water:250})});
  c.push(terrain(4,11,"merfolk",{waterKind:"river",roadAccess:"pontoon",affinities:affinity({water:950})}));
  c[10]=terrain(10,10,"human",{affinities:affinity({fertility:500,trade:500})});
  c.push(terrain(10,11,"human",{affinities:affinity({fertility:900,trade:950})}));
  c[3]=terrain(3,10,"goblin",{waterKind:"river",roadAccess:"bridge"});
  const result=await bake(p,c);
  assert.equal(result.profiles.length,11);
  assert.equal(result.coreRegions.length,11);
  assert.equal(result.settlements.length,11);
  assert.equal(result.regionalPlacementPermille,1000);
  const chosen=id=>result.settlements.find(s=>s.cultureId===id);
  assert.equal(chosen("dwarf").address.z,11);
  assert.equal(chosen("dwarf").suitabilityPermille,935);
  assert.equal(chosen("merfolk").address.z,11);
  assert.equal(chosen("merfolk").aquaticAccess,true);
  assert.equal(chosen("human").address.z,11);
  assert.deepEqual(chosen("human").owner,worldPositionToWorldAddress(1050,1150).zone);
  assert.ok(chosen("human").defenceProfileId==="defence-human");
  assert.equal(result.routes.length,10);
  assert.ok(result.segments.some(s=>s.fromRoadAccess==="bridge"||s.toRoadAccess==="bridge"));
  assert.ok(result.segments.some(s=>s.fromRoadAccess==="pontoon"||s.toRoadAccess==="pontoon"));
  const linked=new Set(result.routes.flatMap(r=>[r.fromSettlementId,r.toSettlementId]));
  assert.equal(linked.size,11);
  assert.equal(new Set(result.segments.map(s=>s.id)).size,result.segments.length);
  assert.deepEqual(result.profiles.find(r=>r.profile.id==="elf").profile.materialProfileIds,[3,23]);
});

test("connected cultural core and roads across wrapped seam with canonical single ownership; poles do not wrap",async()=>{
  const p=profiles({elf:{settlementQuota:2}});
  const c=cells();
  c.push(terrain(999,10,"elf"));
  const result=await bake(p,c);
  const core=result.coreRegions.find(r=>r.cultureId==="elf");
  assert.deepEqual(core.cellIds,[key(0,10),key(999,10)]);
  const seam=result.segments.find(s=>s.crossesWrappedSeam);
  assert.ok(seam);
  assert.deepEqual(seam.ownerTile,{tx:0,tz:1});
  const west=result.tiles.find(t=>t.tile.tx===0&&t.tile.tz===1);
  const east=result.tiles.find(t=>t.tile.tx===99&&t.tile.tz===1);
  assert.ok(west.ownedSegmentIds.includes(seam.id));
  assert.ok(!east.ownedSegmentIds.includes(seam.id));
  assert.ok(west.crossTileSegmentIds.includes(seam.id));
  assert.ok(east.crossTileSegmentIds.includes(seam.id));
  assert.equal(result.tiles.flatMap(t=>t.ownedSegmentIds).length,result.segments.length);
  const polar=cells();
  polar[0]=terrain(0,0,"elf");
  polar.push(terrain(0,499,"elf"));
  await assert.rejects(bake(p,polar),/Disconnected cultural core/);
});

test("mutual frontier compatibility and core reservations, then bounded diaspora",async()=>{
  const p=profiles({
    elf:{settlementQuota:2,compatibleFrontierCultures:["dwarf","gnome"]},
    dwarf:{compatibleFrontierCultures:["elf"]},
    gnome:{compatibleFrontierCultures:["elf"]},
  });
  const c=cells();
  c[0]=terrain(0,10,"elf");
  c[1]=terrain(1,10,"dwarf");
  c.push(terrain(1,11,"dwarf",{affinities:affinity({gentleness:950})}));
  const result=await bake(p,c);
  assert.deepEqual(result.placement.find(r=>r.cultureId==="elf"),{cultureId:"elf",core:1,frontier:1,diaspora:0,total:2});
  assert.deepEqual(result.settlements.find(s=>s.cultureId==="dwarf").address,{x:1,z:11});
  assert.equal(result.settlements.find(s=>s.cultureId==="elf"&&s.locality==="frontier").address.x,1);
  await assert.rejects(bake(profiles({elf:{settlementQuota:2}}),c),/Insufficient eligible regional/);
  const diasporaProfiles=profiles(Object.fromEntries(WORLD_CULTURE_IDS.map(id=>[id,{settlementQuota:id==="elf"?10:0,maximumDiasporaPermille:id==="elf"?100:0}])));
  const diasporaCells=Array.from({length:9},(_,x)=>terrain(x,10,"elf"));
  WORLD_CULTURE_IDS.slice(1).forEach((id,i)=>diasporaCells.push(terrain(9+i,10,id,{settlementAllowed:false})));
  diasporaCells.push(terrain(19,10,null));
  const diaspora=await bake(diasporaProfiles,diasporaCells);
  assert.equal(diaspora.regionalPlacementPermille,900);
  assert.deepEqual(diaspora.placement.find(r=>r.cultureId==="elf"),{cultureId:"elf",core:9,frontier:0,diaspora:1,total:10});
  assert.equal(diaspora.routes.length,9);
  assert.ok(diaspora.settlements.some(s=>s.locality==="diaspora"&&s.address.x===19));
  const noDiaspora=diasporaProfiles.map(p=>p.id==="elf"?{...p,maximumDiasporaPermille:0}:p);
  await assert.rejects(bake(noDiaspora,diasporaCells),/Insufficient eligible regional/);
});

test("deterministic canonical hash/profile input, immutable nested records and v1/stack compatibility",async()=>{
  const p=profiles(),c=cells();
  const before=structuredClone({p,c});
  const first=await bake(p,c);
  const second=await bake(p.toReversed().map(p=>({...p,materialProfileIds:[3,23],styleProfileIds:["style-a","style-b"],structureKitIds:["kit-a","kit-b"]})),c.toReversed());
  assert.deepEqual(first,second);
  assert.deepEqual({p,c},before);
  const {contentHash,...payload}=first;
  assert.equal(contentHash,await sha256Hex(new TextEncoder().encode(JSON.stringify(payload))));
  assert.ok(Object.isFrozen(first.profiles[0].profile.affinityWeights));
  assert.ok(Object.isFrozen(first.routes[0].segmentIds));
  assert.ok(Object.isFrozen(first.settlements[0].owner.tile));
  const changed=await bake(p,c,{terrainHash:"c".repeat(64)});
  assert.notEqual(changed.inputHash,first.inputHash);
  assert.notEqual(changed.contentHash,first.contentHash);
  assert.equal(WORLD_ATLAS_SCHEMA_VERSION,1);
  assert.equal(WORLD_CULTURE_PROFILE_SCHEMA_VERSION,1);
  assert.equal(WORLD_REGIONAL_CIVIL_SCHEMA_VERSION,2);
  assert.equal(typeof bakeWorldSubterraneanIndexV2,"function");
  assert.equal(typeof advanceWorldNaturalEpoch,"function");
});

test("malformed profiles/regions/terrain and disconnected networks reject without constructing impossible routes",async()=>{
  const p=profiles(),c=cells();
  for(const patch of [{schemaVersion:0},{worldId:"other"},{atlasRevision:"?"},{generatorVersion:"?"},{terrainHash:"?"}]) await assert.rejects(bake(p,c,patch),/Invalid/);
  await assert.rejects(bake(p.slice(1),c),/eleven/);
  await assert.rejects(bake([p[1],...p.slice(1)],c),/Duplicate/);
  for(const patch of [{schemaVersion:2},{id:"invalid"},{affinityWeights:affinity()},{maximumDiasporaPermille:101},{settlementQuota:11},{styleProfileIds:[]},{materialProfileIds:[0]},{compatibleFrontierCultures:["elf"]},{compatibleFrontierCultures:["dwarf"]}]) {
    await assert.rejects(bake([{...p[0],...patch},...p.slice(1)],c),/Invalid|Empty|Missing|Asymmetric|own foreign/);
  }
  for(const bad of [[],Array(MAX_WORLD_REGIONAL_CELLS+1).fill(c[0]),[...c,c[0]],c.slice(1),[...c,terrain(1000,10,null)],[...c,terrain(11,-1,null)],[...c,terrain(11,10,null,{waterKind:"river"})],[...c,terrain(11,10,null,{roadAccess:"none"})],[...c,terrain(11,10,null,{roadAccess:"unknown"})]]) {
    await assert.rejects(bake(p,bad),/Invalid|Duplicate|Missing|contradicts/);
  }
  const disconnected=cells();
  disconnected[5]=terrain(5,10,"valkyrie",{settlementAllowed:false,roadAccess:"none",roadNetworkId:null});
  const noValk=p.map(q=>q.id==="valkyrie"?{...q,settlementQuota:0}:q);
  await assert.rejects(bake(noValk,disconnected),/Disconnected road network/);
  const twoNetworks=disconnected.map(c=>c.address.x>5?{...c,roadNetworkId:"network-b"}:c);
  const connected=await bake(noValk,twoNetworks);
  assert.equal(connected.routes.length,8);
  assert.ok(connected.routes.every(r=>!r.cellIds.includes(key(5,10))));
  await assert.rejects(bake(p.map(q=>({...q,settlementQuota:0})),c),/No settlements/);
});

test("bounded 4096-cell double replay; routes remain deterministic across large authored road graph",async()=>{
  const p=profiles();
  const c=Array.from({length:MAX_WORLD_REGIONAL_CELLS},(_,i)=>{
    const x=i%64,z=Math.floor(i/64);
    return terrain(x,z,z===0&&x<11?WORLD_CULTURE_IDS[x]:null,{settlementAllowed:z===0&&x<11});
  });
  const first=await bake(p,c);
  const second=await bake(p,c.toReversed());
  assert.equal(first.contentHash,second.contentHash);
  assert.equal(first.settlements.length,11);
  assert.equal(first.routes.length,10);
  assert.equal(first.segments.length,10);
});
