import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceWorldCivilTransportEpochV2, WORLD_CIVIL_TRANSPORT_SCHEMA_VERSION, MAX_WORLD_CIVIL_OPERATIONS,
  bakeWorldRegionalCivilIndexV2, WORLD_CULTURE_IDS, advanceWorldNaturalEpoch, WORLD_ATLAS_SCHEMA_VERSION, sha256Hex,
} from "../dist/index.js";
const revision="fixture-civil-v2";
const affinity={mountain:0,gentleness:100,climate:0,fertility:0,water:0,cave:0,trade:0,resource:0};
async function region(){
  const profiles=WORLD_CULTURE_IDS.map(id=>({schemaVersion:1,id,compatibleFrontierCultures:[],affinityWeights:affinity,minimumSuitabilityPermille:0,
    settlementQuota:["dwarf","gnome","goblin"].includes(id)?1:0,maximumDiasporaPermille:0,layoutProfileId:"layout",orientationProfileId:"orientation",defenceProfileId:"defence",
    styleProfileIds:["style"],structureKitIds:["kit"],materialProfileIds:[3,5]}));
  const cells=WORLD_CULTURE_IDS.map((id,x)=>({address:{x,z:10},coreCultureId:id,affinities:affinity,waterKind:"land",settlementAllowed:true,roadAccess:"land",roadNetworkId:"district-road"}));
  return bakeWorldRegionalCivilIndexV2({schemaVersion:2,worldId:"origin-shard",atlasRevision:revision,generatorVersion:"0.2.0",terrainHash:"a".repeat(64),profiles,cells});
}
const hash=v=>sha256Hex(new TextEncoder().encode(JSON.stringify(v)));
function fixture(r){
  const id=culture=>r.settlements.find(s=>s.cultureId===culture).id;
  const workshop=id("dwarf"),market=id("gnome"),district=id("goblin");
  const marketRoute=r.routes.find(route=>route.toSettlementId===market).id;
  const districtRoute=r.routes.find(route=>route.toSettlementId===district).id;
  const shared=r.routes.find(route=>route.id===marketRoute).segmentIds[0];
  const exclusive=r.routes.find(route=>route.id===districtRoute).segmentIds.find(id=>id!==shared);
  const snapshot={schemaVersion:2,worldId:"origin-shard",atlasRevision:revision,regionalContentHash:r.contentHash,revision:5,worldDay:89,
    routeIds:[marketRoute,districtRoute],settlements:[workshop,market,district].map(settlementId=>({settlementId,
      stocks:[{materialId:3,units:0,capacityUnits:settlementId===workshop?100:20},{materialId:5,units:settlementId===workshop?5:0,capacityUnits:20}]})),
    segments:[{segmentId:shared,dailyCapacityUnits:6,remainingDailyCapacityUnits:0,wearUnits:0,maximumWearUnits:6,wearPerTransportUnit:1,closedByHost:false},
      {segmentId:exclusive,dailyCapacityUnits:10,remainingDailyCapacityUnits:0,wearUnits:0,maximumWearUnits:10,wearPerTransportUnit:1,closedByHost:false}]};
  return {snapshot,workshop,market,district,marketRoute,districtRoute,shared,exclusive};
}
const op=(sequence,kind,requestedUnits,patch)=>({id:`operation-${sequence}`,sequence,kind,materialId:3,requestedUnits,...patch});
const produce=(i,units,settlementId,materialId=3)=>op(i,"produce",units,{settlementId,materialId});
const consume=(i,units,settlementId)=>op(i,"consume",units,{settlementId});
const transport=(i,units,routeId,fromSettlementId,toSettlementId)=>op(i,"transport",units,{routeId,fromSettlementId,toSettlementId});
const maintain=(i,units,routeId,segmentId,settlementId,wearRecoveryPerUnit=2)=>op(i,"maintain",units,{routeId,segmentId,settlementId,wearRecoveryPerUnit,materialId:5});
const request=(r,s,operations)=>({snapshot:s,expectedAtlasRevision:s.atlasRevision,expectedRegionalContentHash:s.regionalContentHash,
  expectedRevision:s.revision,toWorldDay:s.worldDay+1,regional:r,operations});
const step=(r,s,ops)=>advanceWorldCivilTransportEpochV2(request(r,s,ops));
const stock=(result,settlementId,materialId=3)=>result.snapshot.settlements.find(s=>s.settlementId===settlementId).stocks.find(s=>s.materialId===materialId).units;
const wear=(result,segmentId)=>result.snapshot.segments.find(s=>s.segmentId===segmentId);

test("real regional road paths: daily production, shared route capacity, unmet demand, upkeep and exact material/wear closure",async()=>{
  const r=await region(),f=fixture(r),before=structuredClone(f.snapshot);
  const ops=[produce(0,10,f.workshop),transport(1,4,f.marketRoute,f.workshop,f.market),transport(2,4,f.districtRoute,f.workshop,f.district),
    consume(3,4,f.district),consume(4,3,f.market),maintain(5,2,f.marketRoute,f.shared,f.workshop),transport(6,1,f.marketRoute,f.workshop,f.market)];
  const result=await step(r,f.snapshot,ops);
  assert.deepEqual(f.snapshot,before);
  assert.deepEqual(result.operations.map(o=>o.appliedUnits),[10,4,2,2,3,2,0]);
  assert.deepEqual(result.operations[2].limitingFactors,["road-wear","route-capacity"]);
  assert.deepEqual(result.operations[3].limitingFactors,["stock"]);
  assert.deepEqual(result.operations[6].limitingFactors,["route-capacity"]);
  assert.equal(stock(result,f.workshop),4);assert.equal(stock(result,f.market),1);assert.equal(stock(result,f.district),0);
  assert.equal(stock(result,f.workshop,5),3);
  assert.equal(wear(result,f.shared).wearUnits,2);assert.equal(wear(result,f.shared).remainingDailyCapacityUnits,0);
  assert.equal(wear(result,f.exclusive).wearUnits,2);
  assert.deepEqual(result.materials.find(m=>m.materialId===3),{materialId:3,beforeUnits:0,producedUnits:10,consumedUnits:5,maintenanceUnits:0,transportedUnits:6,afterUnits:5,residualUnits:0});
  assert.deepEqual(result.materials.find(m=>m.materialId===5),{materialId:5,beforeUnits:5,producedUnits:0,consumedUnits:0,maintenanceUnits:2,transportedUnits:0,afterUnits:3,residualUnits:0});
  assert.deepEqual(result.roadWear.find(w=>w.segmentId===f.shared),{segmentId:f.shared,beforeUnits:0,transitWearUnits:6,recoveredUnits:4,afterUnits:2,residualUnits:0});
  assert.equal(result.snapshot.worldDay,90);assert.equal(result.snapshot.revision,6);
  assert.equal(result.northernSeasonIndex,1);assert.equal(result.southernSeasonIndex,3);
  assert.ok(Object.isFrozen(result.snapshot.settlements[0].stocks[0]));
  assert.ok(Object.isFrozen(result.operations[0].limitingFactors));

  // Next morning replenishes capacity, not wear. With maintenance absent, road reaches its cap and closes.
  const next=await step(r,result.snapshot,[produce(0,10,f.workshop),transport(1,6,f.districtRoute,f.workshop,f.district),transport(2,1,f.marketRoute,f.workshop,f.market)]);
  assert.deepEqual(next.operations.map(o=>o.appliedUnits),[10,4,0]);
  assert.deepEqual(next.operations[2].limitingFactors,["road-wear"]);
  assert.equal(wear(next,f.shared).wearUnits,6);
  assert.equal(wear(next,f.shared).remainingDailyCapacityUnits,2);
  const absent=await step(r,next.snapshot,[]);
  assert.equal(wear(absent,f.shared).remainingDailyCapacityUnits,6);
  assert.equal(wear(absent,f.shared).wearUnits,6);
  assert.equal(stock(absent,f.workshop),stock(next,f.workshop)); // no automatic source/sink
  const reopened=await step(r,absent.snapshot,[maintain(0,3,f.marketRoute,f.shared,f.workshop),transport(1,3,f.marketRoute,f.workshop,f.market)]);
  assert.deepEqual(reopened.operations.map(o=>o.appliedUnits),[3,3]);
  assert.equal(wear(reopened,f.shared).wearUnits,3);
});

test("explicit host closure, storage capacity, reverse road direction and whole repair units",async()=>{
  const r=await region(),f=fixture(r);
  const s=structuredClone(f.snapshot);
  s.segments.find(x=>x.segmentId===f.shared).closedByHost=true;
  s.segments.find(x=>x.segmentId===f.shared).wearUnits=1;
  s.settlements.find(x=>x.settlementId===f.market).stocks[0].units=5;
  const blocked=await step(r,s,[maintain(0,5,f.marketRoute,f.shared,f.workshop,3),transport(1,3,f.marketRoute,f.market,f.workshop)]);
  assert.equal(blocked.operations[0].appliedUnits,1);
  assert.equal(blocked.operations[0].wearRecoveredUnits,1);
  assert.deepEqual(blocked.operations[0].limitingFactors,["repair-need"]);
  assert.deepEqual(blocked.operations[1].limitingFactors,["route-closed"]);
  assert.equal(wear(blocked,f.shared).closedByHost,true); // reducer cannot reopen explicit host closure
  const open=structuredClone(blocked.snapshot);
  open.segments.find(x=>x.segmentId===f.shared).closedByHost=false;
  open.settlements.find(x=>x.settlementId===f.workshop).stocks[0].capacityUnits=2;
  const reverse=await step(r,open,[transport(0,5,f.marketRoute,f.market,f.workshop),produce(1,1,f.workshop)]);
  assert.equal(reverse.operations[0].appliedUnits,2);
  assert.deepEqual(reverse.operations[0].limitingFactors,["storage"]);
  assert.equal(reverse.operations[1].appliedUnits,0);
  assert.deepEqual(reverse.operations[1].limitingFactors,["storage"]);
  assert.equal(stock(reverse,f.market),3);
  assert.ok(reverse.materials.every(m=>m.residualUnits===0));
});

test("safe-integer wear arithmetic, zero-rate road, and local-only empty route scope",async()=>{
  const r=await region(),f=fixture(r);
  const near=structuredClone(f.snapshot);
  const segment=near.segments.find(s=>s.segmentId===f.shared);
  segment.dailyCapacityUnits=Number.MAX_SAFE_INTEGER;segment.maximumWearUnits=Number.MAX_SAFE_INTEGER;
  segment.wearUnits=Number.MAX_SAFE_INTEGER-10;segment.wearPerTransportUnit=3;
  near.settlements.find(s=>s.settlementId===f.workshop).stocks[0].units=10;
  const result=await step(r,near,[transport(0,10,f.marketRoute,f.workshop,f.market),maintain(1,1,f.marketRoute,f.shared,f.workshop,Number.MAX_SAFE_INTEGER)]);
  assert.equal(result.operations[0].appliedUnits,3);
  assert.equal(result.operations[0].wearAddedUnits,9);
  assert.equal(result.operations[1].wearRecoveredUnits,Number.MAX_SAFE_INTEGER-1);
  assert.equal(wear(result,f.shared).wearUnits,0);
  assert.ok(result.roadWear.every(w=>w.residualUnits===0));
  const zero=structuredClone(result.snapshot);zero.segments.find(s=>s.segmentId===f.shared).wearPerTransportUnit=0;
  const noWear=await step(r,zero,[transport(0,2,f.marketRoute,f.workshop,f.market)]);
  assert.equal(noWear.operations[0].appliedUnits,2);
  assert.equal(noWear.operations[0].wearAddedUnits,0);
  const local={...f.snapshot,routeIds:[],segments:[],settlements:[f.snapshot.settlements.find(s=>s.settlementId===f.workshop)]};
  const day=await step(r,local,[produce(0,2,f.workshop),consume(1,1,f.workshop)]);
  assert.equal(stock(day,f.workshop),1);
  assert.deepEqual(day.roadWear,[]);
  await assert.rejects(step(r,local,[transport(0,1,f.marketRoute,f.workshop,f.market)]),/Unknown scheduled route/);
});

test("deterministic normalized operation order, inputs/outputs hashes, unchanged v1 and natural epoch",async()=>{
  const r=await region(),f=fixture(r);
  const ops=[produce(0,5,f.workshop),transport(1,3,f.marketRoute,f.workshop,f.market)];
  const first=await step(r,f.snapshot,ops);
  const second=await step(r,{...f.snapshot,routeIds:f.snapshot.routeIds.toReversed(),settlements:f.snapshot.settlements.toReversed().map(s=>({...s,stocks:s.stocks.toReversed()})),segments:f.snapshot.segments.toReversed()},ops.toReversed());
  assert.deepEqual(first,second);
  assert.equal(first.outputHash,await hash(first.snapshot));
  assert.equal(WORLD_CIVIL_TRANSPORT_SCHEMA_VERSION,2);assert.equal(WORLD_ATLAS_SCHEMA_VERSION,1);
  assert.equal(typeof advanceWorldNaturalEpoch,"function");
});

test("fail closed for stale pins, invalid stocks/routes/schedule, forged region/path and unsafe arithmetic",async()=>{
  const r=await region(),f=fixture(r),i=request(r,f.snapshot,[]);
  for(const patch of [{expectedRevision:4},{expectedAtlasRevision:"old"},{expectedRegionalContentHash:"b".repeat(64)},{toWorldDay:91},
    {operations:Array(MAX_WORLD_CIVIL_OPERATIONS+1).fill(produce(0,1,f.workshop))}])await assert.rejects(advanceWorldCivilTransportEpochV2({...i,...patch}),/Stale|exactly one day|Invalid/);
  for(const patch of [{schemaVersion:1},{worldId:"elsewhere"},{settlements:[]},{routeIds:["unknown"]},
    {routeIds:[f.marketRoute,f.marketRoute]},{segments:[]},{settlements:[...f.snapshot.settlements,f.snapshot.settlements[0]]},
    {settlements:[{...f.snapshot.settlements[0],settlementId:"unknown"},...f.snapshot.settlements.slice(1)]},
    {settlements:[{...f.snapshot.settlements[0],stocks:[{materialId:3,units:2,capacityUnits:1}]},...f.snapshot.settlements.slice(1)]},
    {segments:[{...f.snapshot.segments[0],wearUnits:7},f.snapshot.segments[1]]}])await assert.rejects(step(r,{...f.snapshot,...patch},[]),/Invalid|Unknown|Incomplete|Duplicate/);
  for(const ops of [[produce(1,1,f.workshop)],[produce(0,1,f.workshop),produce(0,1,f.workshop)],[produce(0,0,f.workshop)],
    [produce(0,1,f.workshop,65536)],[produce(0,1,f.workshop,123)],[produce(0,1,"unknown")],
    [transport(0,1,f.marketRoute,f.workshop,f.district)],[transport(0,1,"unknown",f.workshop,f.market)],
    [maintain(0,1,f.marketRoute,f.exclusive,f.workshop)],[maintain(0,1,f.marketRoute,f.shared,f.district)],[maintain(0,1,f.marketRoute,f.shared,f.workshop,0)]]) {
    await assert.rejects(step(r,f.snapshot,ops),/Invalid|Unknown|mismatch/);
  }
  const changed=structuredClone(r);changed.regionalPlacementPermille=0;
  await assert.rejects(step(changed,f.snapshot,[]),/regional checksum mismatch/);
  const forged=structuredClone(r);forged.routes[0].segmentIds.reverse();forged.routes[0].cellIds[0]="zone-99-99";
  const payload={...forged};delete payload.contentHash;forged.contentHash=await hash(payload);
  await assert.rejects(step(forged,{...f.snapshot,regionalContentHash:forged.contentHash},[]),/Invalid civil route path/);
  const tooLarge=structuredClone(f.snapshot);
  tooLarge.settlements[0].stocks[0]={materialId:3,capacityUnits:Number.MAX_SAFE_INTEGER,units:Number.MAX_SAFE_INTEGER};
  tooLarge.settlements[1].stocks[0].units=1;
  await assert.rejects(step(r,tooLarge,[]),/material opening stock/);
});

test("three-year deterministic daily district replay, closed stock/wear ledgers and opposite seasons",async()=>{
  const r=await region(),f=fixture(r);
  async function run(){
    let s=f.snapshot,last;
    for(let day=0;day<1080;day++){
      const ops=[produce(0,7,f.workshop),produce(1,3,f.workshop,5),maintain(2,2,f.marketRoute,f.shared,f.workshop,3),
        maintain(3,2,f.districtRoute,f.exclusive,f.workshop,3),transport(4,3,f.marketRoute,f.workshop,f.market),
        transport(5,3,f.districtRoute,f.workshop,f.district),consume(6,3,f.market),consume(7,3,f.district)];
      last=await step(r,s,ops);
      assert.equal(last.southernSeasonIndex,(last.northernSeasonIndex+2)%4);
      assert.ok(last.materials.every(m=>m.residualUnits===0));
      assert.ok(last.roadWear.every(w=>w.residualUnits===0));
      assert.ok(last.snapshot.settlements.every(s=>s.stocks.every(v=>v.units>=0&&v.units<=v.capacityUnits)));
      assert.ok(last.snapshot.segments.every(s=>s.wearUnits>=0&&s.wearUnits<=s.maximumWearUnits));
      s=last.snapshot;
    }
    return last;
  }
  const first=await run(),second=await run();
  assert.equal(first.snapshot.worldDay,1169);
  assert.equal(first.snapshot.revision,1085);
  assert.equal(first.outputHash,second.outputHash);
  assert.deepEqual(first,second);
});
