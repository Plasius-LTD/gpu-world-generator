import assert from "node:assert/strict";
import test from "node:test";
import {advanceWorldNaturalEpoch,prepareWorldLocalPrecipitation,sampleWorldLocalPrecipitation,WORLD_LOCAL_PRECIPITATION_SCHEMA_VERSION} from "../dist/index.js";

const node={id:"surface",kind:"channel",downstreamNodeId:"sink",waterLitres:0,snowWaterEquivalentLitres:0,chaosUnits:0,retainedWaterLitres:0,storageLimitLitres:100000,dailyDischargeCapacityLitres:1000,remainingDischargeLitres:1000,poolAreaSquareMetres:null};
const outlet={...node,id:"sink",kind:"outlet",downstreamNodeId:null,storageLimitLitres:0,dailyDischargeCapacityLitres:0,remainingDischargeLitres:0};
const natural=(temperature=12000,litres=120)=>({snapshot:{schemaVersion:2,worldId:"origin-shard",atlasRevision:"fixture-v2",catchmentId:"local-weather",revision:8,worldDay:5,nodes:[node,outlet]},expectedRevision:8,expectedAtlasRevision:"fixture-v2",expectedCatchmentId:"local-weather",toWorldDay:6,weather:[{nodeId:"surface",precipitationLitres:litres,airTemperatureMilliC:temperature,meltLimitLitres:0}]});
const rect={footprintId:"surface-window",minXMetres:0,minZMetres:0,maxXMetres:12,maxZMetres:10};
const periods=[{intervalId:"first",startWorldSecond:3600,endWorldSecond:5400,phase:"rain",precipitationLitres:30},{intervalId:"later",startWorldSecond:7200,endWorldSecond:9000,phase:"rain",precipitationLitres:90}];
const input=async(n=natural(),intervals=periods)=>{
  const r=await advanceWorldNaturalEpoch(n);
  return {naturalEpoch:n,expectedCommitted:{atlasRevision:r.snapshot.atlasRevision,catchmentId:r.snapshot.catchmentId,worldDay:r.toWorldDay,revision:r.snapshot.revision,inputHash:r.inputHash,outputHash:r.outputHash},nodeId:"surface",footprint:rect,intervals};
};
const request=(p,worldSecond=3600,xMetres=5,zMetres=5)=>({projection:p,expectedProjectionHash:p.projectionHash,expectedAtlasRevision:p.atlasRevision,expectedCatchmentId:p.catchmentId,expectedRevision:p.revision,expectedWorldDay:p.worldDay,expectedNodeId:p.nodeId,worldSecond,xMetres,zMetres});

test("rederives settled natural weather, exact host footprint mass and deterministic half-open local rates",async()=>{
  assert.equal(WORLD_LOCAL_PRECIPITATION_SCHEMA_VERSION,1);
  const source=await input(),backup=structuredClone(source);
  const p=await prepareWorldLocalPrecipitation(source);
  assert.deepEqual(source,backup);
  const reversed=await prepareWorldLocalPrecipitation({...source,intervals:[...periods].reverse()});
  assert.deepEqual(reversed,p);
  assert(Object.isFrozen(p)&&Object.isFrozen(p.intervals)&&Object.isFrozen(p.intervals[0]));
  assert.equal(p.precipitationLitres,120);assert.equal(p.footprint.areaSquareMetres,120);
  assert.deepEqual(p.intervals.map(i=>[i.phase,i.intensityMmPerWorldHour]),[["rain",.5],["rain",1.5]]);
  for(const t of [0,3599,5400,7199,9000,86399])assert.equal((await sampleWorldLocalPrecipitation(request(p,t))).phase,"dry");
  assert.equal((await sampleWorldLocalPrecipitation(request(p,5399))).intensityMmPerWorldHour,.5);
  assert.equal((await sampleWorldLocalPrecipitation(request(p,7200))).intensityMmPerWorldHour,1.5);
  for(const [x,z] of [[-1,5],[12,5],[5,10]])assert.equal((await sampleWorldLocalPrecipitation(request(p,3600,x,z))).status,"outside");
  assert.equal((await sampleWorldLocalPrecipitation(request(p,3600,0,0))).phase,"rain");
  assert.deepEqual(await sampleWorldLocalPrecipitation(request(structuredClone(p))),await sampleWorldLocalPrecipitation(request(p)));
});
test("accepted cold phase and zero-precipitation day remain distinct from thaw",async()=>{
  const snow=await prepareWorldLocalPrecipitation(await input(natural(-1000,120),periods.map(i=>({...i,phase:"snow"}))));
  assert.equal((await sampleWorldLocalPrecipitation(request(snow))).phase,"snow");
  const dry=await prepareWorldLocalPrecipitation(await input(natural(1000,0),[]));
  assert.equal((await sampleWorldLocalPrecipitation(request(dry))).phase,"dry");
  await assert.rejects(prepareWorldLocalPrecipitation(await input(natural(-1000,120))),/phase/i);
  await assert.rejects(prepareWorldLocalPrecipitation(await input(natural(1000,0))),/phase|mass/i);
});
test("reject stale foreign unexpected epochs, mismatched mass and invalid intervals/footprints",async()=>{
  const s=await input();
  for(const [key,bad] of Object.entries({atlasRevision:"foreign",catchmentId:"foreign",worldDay:7,revision:8,inputHash:"0".repeat(64),outputHash:"0".repeat(64)}))
    await assert.rejects(prepareWorldLocalPrecipitation({...s,expectedCommitted:{...s.expectedCommitted,[key]:bad}}),/epoch|commit/i);
  await assert.rejects(prepareWorldLocalPrecipitation({...s,nodeId:"sink"}),/node/i);
  await assert.rejects(prepareWorldLocalPrecipitation({...s,footprint:{...rect,maxXMetres:0}}),/footprint/i);
  await assert.rejects(prepareWorldLocalPrecipitation({...s,footprint:{...rect,minZMetres:NaN}}),/footprint/i);
  await assert.rejects(prepareWorldLocalPrecipitation({...s,footprint:{...rect,maxXMetres:1000001}}),/footprint/i);
  for(const intervals of [
    [],[{...periods[0],precipitationLitres:119}],
    [periods[0],{...periods[1],startWorldSecond:5000}],
    [periods[0],{...periods[1],intervalId:"first"}],
    [periods[0],{...periods[1],endWorldSecond:86401}],
    [{...periods[0],startWorldSecond:5400},periods[1]],
    [{...periods[0],precipitationLitres:-1},periods[1]],
    [{...periods[0],precipitationLitres:0},periods[1]],
    Array.from({length:65},(_,i)=>({...periods[0],intervalId:"p"+i})),
  ])await assert.rejects(prepareWorldLocalPrecipitation({...s,intervals}),/interval|mass/i);
});
test("serialized projections are independently bound to trusted current identity and receipt bytes",async()=>{
  const p=await prepareWorldLocalPrecipitation(await input());
  for(const [key,bad] of Object.entries({expectedAtlasRevision:"foreign",expectedCatchmentId:"foreign",expectedRevision:10,expectedWorldDay:7,expectedNodeId:"sink",expectedProjectionHash:"0".repeat(64),worldSecond:86400,xMetres:NaN,zMetres:Infinity}))
    await assert.rejects(sampleWorldLocalPrecipitation({...request(p),[key]:bad}),/projection|position|time/i);
  const forged=structuredClone(p);forged.intervals[0].intensityMmPerWorldHour=99;
  await assert.rejects(sampleWorldLocalPrecipitation(request(forged)),/hash/i);
  const moved=structuredClone(p);moved.footprint.maxXMetres=13;
  await assert.rejects(sampleWorldLocalPrecipitation(request(moved)),/hash/i);
  const huge=structuredClone(p);huge.intervals=Array(65).fill(huge.intervals[0]);
  await assert.rejects(sampleWorldLocalPrecipitation(request(huge)),/projection|interval/i);
});
