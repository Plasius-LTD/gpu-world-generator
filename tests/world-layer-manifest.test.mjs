import assert from "node:assert/strict";
import test from "node:test";
import {
  composeWorldAtlasLayerManifestV2, selectWorldAtlasLayerDescriptorsV2, WORLD_ATLAS_CUMULATIVE_LAYER_ORDER,
  WORLD_LAYER_MANIFEST_SCHEMA_VERSION, WORLD_ATLAS_SCHEMA_VERSION, ORIGIN_SHARD_ATLAS_SPEC, WORLD_ATLAS_COUNTS,
  bakeWorldSubterraneanIndexV2, bakeWorldRegionalCivilIndexV2, advanceWorldNaturalEpoch, WORLD_CULTURE_IDS,
  sha256Hex, MAX_WORLD_LAYER_DESCRIPTORS, MAX_WORLD_LAYER_CATCHMENTS,
} from "../dist/index.js";
const encode=v=>new TextEncoder().encode(JSON.stringify(v));
const hash=v=>sha256Hex(encode(v));
const revision="fixture-layer-v2",generator="0.2.0";
const sourceHash="a".repeat(64),terrainHash="b".repeat(64);
const baseDiagnostics={oceanCoverage:0.4,mountainCoverage:0.1,riverZoneCount:0,lakeZoneCount:0,flowCycleCount:0,invalidDrainageTerminationCount:0};
const baseRevision="fixture-base-v1",baseGenerator="0.0.26";
const baseOverview=Array.from({length:WORLD_ATLAS_COUNTS.tileCount},(_,i)=>({
  key:{tx:i%100,tz:Math.floor(i/100)},meanElevationM:100,meanTemperatureC:10,meanPrecipitationMm:100,
  oceanFraction:0,mountainFraction:0,riverZoneCount:0,dominantBiome:"temperate-forest",
}));
const baseIndex=Array.from({length:WORLD_ATLAS_COUNTS.tileCount},(_,i)=>{
  const key={tx:i%100,tz:Math.floor(i/100)},contentHash="d".repeat(64);
  return {key,path:`worlds/origin-shard/${baseRevision}/tiles/${key.tx}-${key.tz}.${contentHash}.pwat`,contentHash,byteLength:1024};
});
async function baseEvidence(overview=baseOverview,index=baseIndex,diagnostics=baseDiagnostics) {
  const overviewBytes=encode(overview),tileIndexBytes=encode(index);
  const reference=async(name,bytes)=>{
    const contentHash=await sha256Hex(bytes);
    return {path:`worlds/origin-shard/${baseRevision}/${name}.${contentHash}.v1.json`,contentHash,byteLength:bytes.byteLength,contentType:"application/json"};
  };
  const overviewRef=await reference("overview",overviewBytes),indexRef=await reference("tile-index",tileIndexBytes);
  const identity={schemaVersion:1,worldId:"origin-shard",atlasRevision:baseRevision,generatorVersion:baseGenerator,seed:42,spec:ORIGIN_SHARD_ATLAS_SPEC};
  const atlasChecksum=await hash({...identity,diagnostics,overviewHash:overviewRef.contentHash,tileIndexHash:indexRef.contentHash});
  return {manifest:{...identity,tileCount:5000,overview:overviewRef,tileIndex:indexRef,atlasChecksum},diagnostics,overviewBytes,tileIndexBytes};
}
const caveCell=(x,z,y)=>({address:{x,z,y},surfaceElevationM:0,bedrock:"limestone",faultPermille:0,karstPermille:800,volcanicPermille:0,waterTableElevationM:null,supportPermille:700,depositMaterialIds:[3]});
const caveInput={schemaVersion:2,worldId:"origin-shard",atlasRevision:revision,generatorVersion:generator,geologyHash:sourceHash,geologySeed:7,minimumFormationPermille:600,minimumSupportPermille:500,
  cells:[caveCell(9999,100,247),caveCell(0,100,247),caveCell(0,100,248)]};
const affinity={mountain:0,gentleness:1000,climate:0,fertility:0,water:0,cave:0,trade:0,resource:0};
const terrain=(x,z,coreCultureId)=>({address:{x,z},coreCultureId,affinities:affinity,waterKind:"land",settlementAllowed:true,roadAccess:"land",roadNetworkId:"road"});
const profiles=WORLD_CULTURE_IDS.map(id=>({schemaVersion:1,id,compatibleFrontierCultures:[],affinityWeights:affinity,minimumSuitabilityPermille:0,
  settlementQuota:id==="elf"?2:1,maximumDiasporaPermille:0,layoutProfileId:"layout",orientationProfileId:"orientation",defenceProfileId:"defence",styleProfileIds:["style"],structureKitIds:["kit"],materialProfileIds:[3]}));
const regionalInput={schemaVersion:2,worldId:"origin-shard",atlasRevision:revision,generatorVersion:generator,terrainHash,profiles,
  cells:[...WORLD_CULTURE_IDS.map((id,i)=>terrain(i,10,id)),terrain(999,10,"elf")]};
function epoch(id) {
  const channel={id:"channel",kind:"channel",downstreamNodeId:"outlet",waterLitres:200,snowWaterEquivalentLitres:0,chaosUnits:10,retainedWaterLitres:0,storageLimitLitres:1000,dailyDischargeCapacityLitres:50,remainingDischargeLitres:50,poolAreaSquareMetres:null};
  const outlet={id:"outlet",kind:"outlet",downstreamNodeId:null,waterLitres:0,snowWaterEquivalentLitres:0,chaosUnits:0,retainedWaterLitres:0,storageLimitLitres:0,dailyDischargeCapacityLitres:0,remainingDischargeLitres:0,poolAreaSquareMetres:null};
  const snapshot={schemaVersion:2,worldId:"origin-shard",atlasRevision:revision,catchmentId:id,revision:0,worldDay:89,nodes:[channel,outlet]};
  return {snapshot,expectedRevision:0,expectedAtlasRevision:revision,expectedCatchmentId:id,toWorldDay:90,weather:[{nodeId:"channel",precipitationLitres:10,airTemperatureMilliC:5000,meltLimitLitres:0}]};
}
async function fixture(base=awaitBase()) {
  const b=await base;
  const cave=await bakeWorldSubterraneanIndexV2(caveInput),regional=await bakeWorldRegionalCivilIndexV2(regionalInput);
  const natural=await Promise.all(["west-catchment","east-catchment"].map(async id=>{
    const input=epoch(id),result=await advanceWorldNaturalEpoch(input);
    return {expectedCatchmentId:id,expectedInputHash:result.inputHash,input,result};
  }));
  return {schemaVersion:2,worldId:"origin-shard",atlasRevision:revision,generatorVersion:generator,
    expectedBaseAtlasChecksum:b.manifest.atlasChecksum,expectedGeologyHash:sourceHash,expectedGeologySeed:7,expectedTerrainHash:terrainHash,
    expectedSubterraneanInputHash:cave.inputHash,expectedRegionalInputHash:regional.inputHash,expectedWorldDay:90,base:b,
    subterranean:{input:caveInput,result:cave},regional:{input:regionalInput,result:regional},natural};
}
function awaitBase(){return baseEvidence();}
const select=(bundle,patch={})=>selectWorldAtlasLayerDescriptorsV2({bundle,expectedManifestHash:bundle.manifest.contentHash,expectedAtlasRevision:revision,tile:{tx:0,tz:1},slabY:-2,maxDescriptorCount:MAX_WORLD_LAYER_DESCRIPTORS,...patch});

test("compose immutable non-publishable v2 manifest from verified base bytes and exact deterministic replay",async()=>{
  const input=await fixture();
  const bundle=await composeWorldAtlasLayerManifestV2(input);
  assert.equal(bundle.manifest.qualification,"bounded-layer-slice");
  assert.equal(bundle.manifest.schemaVersion,WORLD_LAYER_MANIFEST_SCHEMA_VERSION);
  assert.equal(WORLD_ATLAS_SCHEMA_VERSION,1);
  assert.deepEqual(bundle.manifest.spec,ORIGIN_SHARD_ATLAS_SPEC);
  assert.deepEqual(bundle.manifest.layerOrder,WORLD_ATLAS_CUMULATIVE_LAYER_ORDER);
  assert.equal(bundle.manifest.base.atlasChecksum,input.expectedBaseAtlasChecksum);
  assert.equal(bundle.manifest.worldDay,90);
  assert.deepEqual(bundle.manifest.natural.map(n=>n.catchmentId),["east-catchment","west-catchment"]);
  assert.equal(bundle.manifest.subterranean.inputHash,input.expectedSubterraneanInputHash);
  assert.equal(bundle.manifest.regional.contentHash,input.regional.result.contentHash);
  assert.ok(bundle.manifest.missing.includes("physical-materialization"));
  assert.ok(Object.isFrozen(bundle.manifest.natural[0]));
  const {contentHash,...payload}=bundle.manifest;
  assert.equal(await hash(payload),contentHash);
  const reordered={...input,natural:input.natural.toReversed(),subterranean:{...input.subterranean,input:{...caveInput,cells:caveInput.cells.toReversed()}},regional:{...input.regional,input:{...regionalInput,profiles:profiles.toReversed(),cells:regionalInput.cells.toReversed()}}};
  assert.deepEqual(await composeWorldAtlasLayerManifestV2(reordered),bundle);
});

test("fail closed for unpinned source identity/day, altered receipt, and internally rehashed forged cave/regional result",async()=>{
  const input=await fixture();
  for(const patch of [{schemaVersion:1},{worldId:"elsewhere"},{atlasRevision:baseRevision},{generatorVersion:"other"},
    {expectedGeologyHash:"c".repeat(64)},{expectedTerrainHash:"c".repeat(64)},{expectedGeologySeed:8},
    {expectedSubterraneanInputHash:"c".repeat(64)},{expectedRegionalInputHash:"c".repeat(64)},{expectedWorldDay:91},
    {natural:[]},{natural:[input.natural[0],input.natural[0]]},{natural:Array(MAX_WORLD_LAYER_CATCHMENTS+1).fill(input.natural[0])},
    {expectedBaseAtlasChecksum:"c".repeat(64)}]) {
    await assert.rejects(composeWorldAtlasLayerManifestV2({...input,...patch}),/Invalid|Unsupported|mismatch|differ|Duplicate/);
  }
  const fakeCave=structuredClone(input.subterranean.result);
  fakeCave.nodes[0].requiresSupport=!fakeCave.nodes[0].requiresSupport;
  const cPayload={...fakeCave};delete cPayload.contentHash;
  fakeCave.contentHash=await hash(cPayload);
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,subterranean:{...input.subterranean,result:fakeCave}}),/Subterranean replay mismatch/);
  const fakeRegional=structuredClone(input.regional.result);
  fakeRegional.regionalPlacementPermille=100;
  const rPayload={...fakeRegional};delete rPayload.contentHash;
  fakeRegional.contentHash=await hash(rPayload);
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,regional:{...input.regional,result:fakeRegional}}),/Regional replay mismatch/);
  const natural=structuredClone(input.natural);
  natural[0].result.water.exportedLitres++;
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,natural}),/Natural replay mismatch/);
});

test("verify actual base bytes, canonical complete index order, path, schema and diagnostics",async()=>{
  const input=await fixture();
  const wrong=structuredClone(input.base);
  wrong.overviewBytes[0]^=1;
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,base:wrong}),/Base content checksum/);
  const wrongLength=structuredClone(input.base);wrongLength.overviewBytes=wrongLength.overviewBytes.slice(1);
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,base:wrongLength}),/Invalid base index byte length/);
  const wrongRef=structuredClone(input.base);wrongRef.manifest.overview.path="elsewhere";
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,base:wrongRef}),/Invalid base asset path/);
  const wrongD=structuredClone(input.base);wrongD.diagnostics.flowCycleCount=1;
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,base:wrongD}),/Base content checksum/);
  const wrongTopology=structuredClone(input.base);wrongTopology.manifest.spec.widthM=10;
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,base:wrongTopology}),/Invalid base atlas topology/);
  const malformedIndex=baseIndex.slice();malformedIndex[0]={...baseIndex[0],key:{tx:1,tz:0}};
  const corrupt=await baseEvidence(baseOverview,malformedIndex);
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,base:corrupt,expectedBaseAtlasChecksum:corrupt.manifest.atlasChecksum}),/Invalid base tile ordering/);
  const short=await baseEvidence(baseOverview.slice(1),baseIndex);
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,base:short,expectedBaseAtlasChecksum:short.manifest.atlasChecksum}),/Incomplete base index/);
  const malformedOverview=baseOverview.slice();malformedOverview[0]=null;
  const recordBase=await baseEvidence(malformedOverview,baseIndex);
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,base:recordBase,expectedBaseAtlasChecksum:recordBase.manifest.atlasChecksum}),/Invalid index record/);
  const badBiome=baseOverview.slice();badBiome[0]={...badBiome[0],dominantBiome:"unknown"};
  const biomeBase=await baseEvidence(badBiome,baseIndex);
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,base:biomeBase,expectedBaseAtlasChecksum:biomeBase.manifest.atlasChecksum}),/Invalid overview biome/);
  const badPath=baseIndex.slice();badPath[0]={...baseIndex[0],path:"elsewhere"};
  const pathBase=await baseEvidence(baseOverview,badPath);
  await assert.rejects(composeWorldAtlasLayerManifestV2({...input,base:pathBase,expectedBaseAtlasChecksum:pathBase.manifest.atlasChecksum}),/Invalid base tile asset path/);
});

test("bounded tile/slab descriptor selection with wrapped seam references and immutable exact receipt",async()=>{
  const bundle=await composeWorldAtlasLayerManifestV2(await fixture());
  const result=await select(bundle);
  assert.deepEqual(result.subterranean.ownedNodes.map(n=>n.id),["cave-0-100-247"]);
  assert.deepEqual(result.subterranean.referencedNodes.map(n=>n.id),["cave-0-100-248","cave-9999-100-247"]);
  assert.equal(result.subterranean.intersectingEdges.length,2);
  assert.ok(result.subterranean.intersectingEdges.some(e=>e.crossesWrappedSeam));
  assert.ok(result.civilSurface.intersectingSegments.some(s=>s.crossesWrappedSeam));
  assert.equal(result.naturalReferences.length,2);
  const {selectionHash,...payload}=result;
  assert.equal(selectionHash,await hash(payload));
  assert.deepEqual(await select(bundle),result);
  assert.ok(Object.isFrozen(result.subterranean.referencedNodes[0].address));
  const west=await select(bundle,{tile:{tx:99,tz:1}});
  assert.deepEqual(west.subterranean.ownedNodes.map(n=>n.id),["cave-9999-100-247"]);
  assert.equal(west.subterranean.intersectingEdges.find(e=>e.crossesWrappedSeam).id,result.subterranean.intersectingEdges.find(e=>e.crossesWrappedSeam).id);
  const up=await select(bundle,{slabY:-1});
  assert.deepEqual(up.subterranean.ownedNodes.map(n=>n.id),["cave-0-100-248"]);
  assert.deepEqual(up.civilSurface,result.civilSurface);
  const empty=await select(bundle,{tile:{tx:50,tz:20},slabY:1});
  assert.deepEqual(empty.subterranean.ownedNodes,[]);
  assert.deepEqual(empty.civilSurface.intersectingSegments,[]);
  assert.equal(empty.descriptorCount,2); // only nonspatial natural references
  await assert.rejects(select(bundle,{maxDescriptorCount:1}),/budget exceeded/);
  await assert.rejects(select(bundle,{tile:{tx:100,tz:0}}),/Invalid tile/);
  await assert.rejects(select(bundle,{slabY:80}),/Invalid slab/);
});

test("selection rejects tampered layer contents, natural receipt and stale manifest pin",async()=>{
  const bundle=await composeWorldAtlasLayerManifestV2(await fixture());
  await assert.rejects(select(bundle,{expectedManifestHash:"d".repeat(64)}),/manifest pin mismatch/);
  await assert.rejects(select(bundle,{expectedAtlasRevision:"old"}),/manifest pin mismatch/);
  const c=structuredClone(bundle);c.subterranean.nodes[0].slabY=20;
  await assert.rejects(select(c),/bundle checksum mismatch/);
  const r=structuredClone(bundle);r.regional.segments[0].crossesWrappedSeam=false;r.regional.segments[0].ownerTile.tx=22;
  await assert.rejects(select(r),/bundle checksum mismatch/);
  const oversizedC=structuredClone(bundle);oversizedC.subterranean.nodes=Array(16_385).fill(oversizedC.subterranean.nodes[0]);
  await assert.rejects(select(oversizedC),/Invalid cave result bounds/);
  const oversizedR=structuredClone(bundle);oversizedR.regional.settlements=Array(111).fill(oversizedR.regional.settlements[0]);
  await assert.rejects(select(oversizedR),/Invalid regional result bounds/);
  const oversizedN=structuredClone(bundle);oversizedN.natural[0].snapshot.nodes=Array(257).fill(oversizedN.natural[0].snapshot.nodes[0]);
  await assert.rejects(select(oversizedN),/Invalid natural receipt bounds/);
  const missingN=structuredClone(bundle);missingN.natural.pop();
  await assert.rejects(select(missingN),/Natural bundle count mismatch/);
  const n=structuredClone(bundle);n.natural[0].water.exportedLitres++;
  await assert.rejects(select(n),/Natural bundle checksum mismatch/);
  const m=structuredClone(bundle);m.manifest.layerOrder.reverse();
  await assert.rejects(select(m),/manifest pin mismatch/);
});
