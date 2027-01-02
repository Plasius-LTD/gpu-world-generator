import { sha256Hex } from "./world-atlas-codec";
import { MAX_WORLD_REGIONAL_CELLS, type WorldRegionalCivilIndexV2, type WorldRegionalRoadV2 } from "./world-regional-civil";

export const WORLD_CIVIL_TRANSPORT_SCHEMA_VERSION=2 as const;
export const MAX_WORLD_CIVIL_SETTLEMENTS=64 as const;
export const MAX_WORLD_CIVIL_ROUTE_SEGMENTS=512 as const;
export const MAX_WORLD_CIVIL_OPERATIONS=1024 as const;
const TOKEN=/^[a-z0-9][a-z0-9._-]{0,127}$/u;
const SHA=/^[a-f0-9]{64}$/u;

export interface WorldCivilStockV2 {
  readonly materialId:number;
  readonly units:number;
  readonly capacityUnits:number;
}
export interface WorldCivilSettlementStockV2 {
  readonly settlementId:string;
  readonly stocks:readonly WorldCivilStockV2[];
}
export interface WorldCivilRoadConditionV2 {
  readonly segmentId:string;
  /** Explicit host-authored unit capacity and wear; not a universal road rate. */
  readonly dailyCapacityUnits:number;
  readonly remainingDailyCapacityUnits:number;
  readonly wearUnits:number;
  readonly maximumWearUnits:number;
  readonly wearPerTransportUnit:number;
  readonly closedByHost:boolean;
}
export interface WorldCivilTransportSnapshotV2 {
  readonly schemaVersion:typeof WORLD_CIVIL_TRANSPORT_SCHEMA_VERSION;
  readonly worldId:"origin-shard";
  readonly atlasRevision:string;
  readonly regionalContentHash:string;
  readonly revision:number;
  readonly worldDay:number;
  readonly routeIds:readonly string[];
  readonly settlements:readonly WorldCivilSettlementStockV2[];
  readonly segments:readonly WorldCivilRoadConditionV2[];
}
interface WorldCivilOperationBaseV2 {
  readonly id:string;
  readonly sequence:number;
  readonly materialId:number;
  readonly requestedUnits:number;
}
export interface WorldCivilLocalOperationV2 extends WorldCivilOperationBaseV2 {
  readonly kind:"produce"|"consume";
  readonly settlementId:string;
}
export interface WorldCivilTransferOperationV2 extends WorldCivilOperationBaseV2 {
  readonly kind:"transport";
  readonly routeId:string;
  readonly fromSettlementId:string;
  readonly toSettlementId:string;
}
export interface WorldCivilMaintenanceOperationV2 extends WorldCivilOperationBaseV2 {
  readonly kind:"maintain";
  readonly routeId:string;
  readonly segmentId:string;
  readonly settlementId:string;
  /** Explicit host-authored wear recovery per consumed whole material unit. */
  readonly wearRecoveryPerUnit:number;
}
export type WorldCivilOperationV2=WorldCivilLocalOperationV2|WorldCivilTransferOperationV2|WorldCivilMaintenanceOperationV2;
export interface WorldCivilTransportEpochInputV2 {
  readonly snapshot:WorldCivilTransportSnapshotV2;
  readonly expectedAtlasRevision:string;
  readonly expectedRegionalContentHash:string;
  readonly expectedRevision:number;
  readonly toWorldDay:number;
  readonly regional:WorldRegionalCivilIndexV2;
  /** Explicit authored sequence. No client command or automatic economic rate. */
  readonly operations:readonly WorldCivilOperationV2[];
}
export type WorldCivilLimitingFactorV2="stock"|"storage"|"route-closed"|"route-capacity"|"road-wear"|"repair-need";
export interface WorldCivilOperationReceiptV2 {
  readonly id:string;
  readonly sequence:number;
  readonly kind:WorldCivilOperationV2["kind"];
  readonly materialId:number;
  readonly requestedUnits:number;
  readonly appliedUnits:number;
  readonly unmetUnits:number;
  readonly limitingFactors:readonly WorldCivilLimitingFactorV2[];
  readonly wearAddedUnits:number;
  readonly wearRecoveredUnits:number;
}
export interface WorldCivilMaterialClosureV2 {
  readonly materialId:number;
  readonly beforeUnits:number;
  readonly producedUnits:number;
  readonly consumedUnits:number;
  readonly maintenanceUnits:number;
  readonly transportedUnits:number;
  readonly afterUnits:number;
  readonly residualUnits:number;
}
export interface WorldCivilWearClosureV2 {
  readonly segmentId:string;
  readonly beforeUnits:number;
  readonly transitWearUnits:number;
  readonly recoveredUnits:number;
  readonly afterUnits:number;
  readonly residualUnits:number;
}
export interface WorldCivilTransportEpochResultV2 {
  readonly schemaVersion:typeof WORLD_CIVIL_TRANSPORT_SCHEMA_VERSION;
  readonly fromWorldDay:number;
  readonly toWorldDay:number;
  readonly northernSeasonIndex:number;
  readonly southernSeasonIndex:number;
  readonly inputHash:string;
  readonly outputHash:string;
  readonly snapshot:WorldCivilTransportSnapshotV2;
  readonly operations:readonly WorldCivilOperationReceiptV2[];
  readonly materials:readonly WorldCivilMaterialClosureV2[];
  readonly roadWear:readonly WorldCivilWearClosureV2[];
}
type Mutable<T>={-readonly [K in keyof T]:T[K]};
const compare=(a:string,b:string):number=>a<b?-1:a>b?1:0;
function token(v:string,name:string,pattern:RegExp=TOKEN):string{
  if(typeof v!=="string"||!pattern.test(v))throw new Error(`Invalid ${name}`);
  return v;
}
function amount(v:number,name:string,min=0,max=Number.MAX_SAFE_INTEGER):number{
  if(!Number.isSafeInteger(v)||v<min||v>max)throw new Error(`Invalid ${name}`);
  return v===0?0:v;
}
function add(a:number,b:number,name:string):number{return amount(a+b,name);}
function material(id:number):number{return amount(id,"material ID",1,65535);}
async function digest(value:unknown):Promise<string>{return sha256Hex(new TextEncoder().encode(JSON.stringify(value)));}
function stock(value:WorldCivilStockV2):WorldCivilStockV2{
  const capacityUnits=amount(value.capacityUnits,"stock capacity");
  return Object.freeze({materialId:material(value.materialId),units:amount(value.units,"stock units",0,capacityUnits),capacityUnits});
}
function settlement(value:WorldCivilSettlementStockV2):WorldCivilSettlementStockV2{
  if(!value||!Array.isArray(value.stocks)||!value.stocks.length||value.stocks.length>32)throw new Error("Invalid settlement stock count");
  const stocks=value.stocks.map(stock).sort((a,b)=>a.materialId-b.materialId);
  if(new Set(stocks.map(s=>s.materialId)).size!==stocks.length)throw new Error("Duplicate settlement stock");
  return Object.freeze({settlementId:token(value.settlementId,"settlement ID"),stocks:Object.freeze(stocks)});
}
function segment(value:WorldCivilRoadConditionV2):WorldCivilRoadConditionV2{
  if(!value||typeof value.closedByHost!=="boolean")throw new Error("Invalid segment closure");
  const dailyCapacityUnits=amount(value.dailyCapacityUnits,"daily capacity"),maximumWearUnits=amount(value.maximumWearUnits,"maximum wear",1);
  return Object.freeze({segmentId:token(value.segmentId,"segment ID"),dailyCapacityUnits,
    remainingDailyCapacityUnits:amount(value.remainingDailyCapacityUnits,"remaining capacity",0,dailyCapacityUnits),
    wearUnits:amount(value.wearUnits,"wear",0,maximumWearUnits),maximumWearUnits,
    wearPerTransportUnit:amount(value.wearPerTransportUnit,"wear per unit"),closedByHost:value.closedByHost});
}
function operation(value:WorldCivilOperationV2):WorldCivilOperationV2{
  if(!value)throw new Error("Invalid civil operation");
  const base={id:token(value.id,"operation ID"),sequence:amount(value.sequence,"operation sequence",0,MAX_WORLD_CIVIL_OPERATIONS-1),
    materialId:material(value.materialId),requestedUnits:amount(value.requestedUnits,"requested units",1)};
  switch(value.kind){
    case "produce":case "consume":return Object.freeze({...base,kind:value.kind,settlementId:token(value.settlementId,"settlement ID")});
    case "transport":return Object.freeze({...base,kind:value.kind,routeId:token(value.routeId,"route ID"),
      fromSettlementId:token(value.fromSettlementId,"source settlement"),toSettlementId:token(value.toSettlementId,"destination settlement")});
    case "maintain":return Object.freeze({...base,kind:value.kind,routeId:token(value.routeId,"route ID"),
      segmentId:token(value.segmentId,"segment ID"),settlementId:token(value.settlementId,"settlement ID"),
      wearRecoveryPerUnit:amount(value.wearRecoveryPerUnit,"wear recovery per unit",1)});
    default:throw new Error("Invalid civil operation kind");
  }
}
function limiter(request:number,limits:readonly {factor:WorldCivilLimitingFactorV2;units:number}[]):{applied:number;factors:readonly WorldCivilLimitingFactorV2[]}{
  const applied=Math.min(request,...limits.map(l=>l.units));
  const factors=applied<request?[...new Set(limits.filter(l=>l.units===applied).map(l=>l.factor))].sort(compare):[];
  return {applied,factors:Object.freeze(factors)};
}
function closure(before:number,source:number,after:number,sink:number,name:string):number{
  const residual=add(before,source,name)-add(after,sink,name);
  if(residual!==0)throw new Error(`${name} conservation failure`);
  return residual;
}

/** Portable one-day civil stock/road reducer. Exact host-authored schedules only.
 * No stock/fee creation beyond explicit source records, no clock, authority or writes. */
export async function advanceWorldCivilTransportEpochV2(input:WorldCivilTransportEpochInputV2):Promise<WorldCivilTransportEpochResultV2>{
  const raw=input.snapshot;
  if(!raw||raw.schemaVersion!==2||raw.worldId!=="origin-shard")throw new Error("Invalid civil snapshot");
  const atlasRevision=token(raw.atlasRevision,"atlas revision");
  const regionalContentHash=token(raw.regionalContentHash,"regional hash",SHA);
  const revision=amount(raw.revision,"revision"),worldDay=amount(raw.worldDay,"world day");
  if(token(input.expectedAtlasRevision,"atlas pin")!==atlasRevision||
     token(input.expectedRegionalContentHash,"regional pin",SHA)!==regionalContentHash||
     amount(input.expectedRevision,"revision pin")!==revision)throw new Error("Stale civil snapshot identity");
  const nextRevision=add(revision,1,"next revision"),toWorldDay=amount(input.toWorldDay,"target day");
  if(toWorldDay!==add(worldDay,1,"next day"))throw new Error("Civil epoch must advance exactly one day");
  const supplied=input.regional;
  if(supplied.schemaVersion!==2||supplied.worldId!=="origin-shard"||supplied.atlasRevision!==atlasRevision||supplied.contentHash!==regionalContentHash)throw new Error("Civil regional identity mismatch");
  if(!Array.isArray(supplied.settlements)||supplied.settlements.length>110||!Array.isArray(supplied.routes)||supplied.routes.length>110||
     !Array.isArray(supplied.segments)||supplied.segments.length>MAX_WORLD_REGIONAL_CELLS*2)throw new Error("Invalid civil regional bounds");
  const regional=structuredClone(supplied);
  const {contentHash,...regionalPayload}=regional;
  if(!Array.isArray(raw.settlements)||!raw.settlements.length||raw.settlements.length>MAX_WORLD_CIVIL_SETTLEMENTS||
     !Array.isArray(raw.routeIds)||raw.routeIds.length>MAX_WORLD_CIVIL_SETTLEMENTS||
     !Array.isArray(raw.segments)||raw.segments.length>MAX_WORLD_CIVIL_ROUTE_SEGMENTS)throw new Error("Invalid civil snapshot bounds");
  const settlements=raw.settlements.map(settlement).sort((a,b)=>compare(a.settlementId,b.settlementId));
  const routeIds=raw.routeIds.map(id=>token(id,"route ID")).sort(compare);
  const segments=raw.segments.map(segment).sort((a,b)=>compare(a.segmentId,b.segmentId));
  if(new Set(settlements.map(s=>s.settlementId)).size!==settlements.length||
     new Set(routeIds).size!==routeIds.length||new Set(segments.map(s=>s.segmentId)).size!==segments.length)throw new Error("Duplicate civil snapshot identity");
  const regionSettlementMap=new Map(regional.settlements.map(s=>[s.id,s]));
  const regionSettlements=new Set(regionSettlementMap.keys());
  const settlementIds=new Set(settlements.map(s=>s.settlementId));
  if(settlements.some(s=>!regionSettlements.has(s.settlementId)))throw new Error("Unknown civil settlement");
  const routeSet=new Set(routeIds);
  const routes=new Map(regional.routes.filter(r=>routeSet.has(r.id)).map(r=>[r.id,r]));
  if(routes.size!==routeIds.length)throw new Error("Unknown civil route");
  const regionSegmentMap=new Map(regional.segments.map(s=>[s.id,s])),requiredSegments=new Set<string>();
  if(regionSettlementMap.size!==regional.settlements.length||regionSegmentMap.size!==regional.segments.length||new Set(regional.routes.map(r=>r.id)).size!==regional.routes.length)throw new Error("Duplicate regional graph identity");
  for(const route of routes.values()){
    if(!settlementIds.has(route.fromSettlementId)||!settlementIds.has(route.toSettlementId))throw new Error("Missing civil route endpoint");
    const from=regionSettlementMap.get(route.fromSettlementId)!,to=regionSettlementMap.get(route.toSettlementId)!;
    if(from.roadNetworkId!==route.networkId||to.roadNetworkId!==route.networkId||
       !route.segmentIds.length||route.segmentIds.length!==route.cellIds.length-1||
       new Set(route.segmentIds).size!==route.segmentIds.length||new Set(route.cellIds).size!==route.cellIds.length||
       route.cellIds[0]!==`zone-${from.address.x}-${from.address.z}`||route.cellIds[route.cellIds.length-1]!==`zone-${to.address.x}-${to.address.z}`)throw new Error("Invalid civil route path");
    for(const [i,id] of route.segmentIds.entries()){
      const segment=regionSegmentMap.get(id);
      const a=route.cellIds[i],b=route.cellIds[i+1];
      if(!segment||!((segment.fromCellId===a&&segment.toCellId===b)||(segment.fromCellId===b&&segment.toCellId===a)))throw new Error("Invalid civil route segments");
      requiredSegments.add(id);
    }
  }
  if(segments.length!==requiredSegments.size||segments.some(s=>!requiredSegments.has(s.segmentId)))throw new Error("Incomplete or extraneous civil segment states");
  if(!Array.isArray(input.operations)||input.operations.length>MAX_WORLD_CIVIL_OPERATIONS)throw new Error("Invalid civil operation count");
  const operations=input.operations.map(operation).sort((a,b)=>a.sequence-b.sequence);
  if(new Set(operations.map(o=>o.id)).size!==operations.length||operations.some((o,i)=>o.sequence!==i))throw new Error("Invalid civil operation ordering");
  const snapshot=Object.freeze({schemaVersion:WORLD_CIVIL_TRANSPORT_SCHEMA_VERSION,worldId:"origin-shard" as const,atlasRevision,
    regionalContentHash,revision,worldDay,routeIds:Object.freeze(routeIds),settlements:Object.freeze(settlements),segments:Object.freeze(segments)});
  const [verifiedRegionalHash,inputHash]=await Promise.all([digest(regionalPayload),digest({snapshot,toWorldDay,operations})]);
  if(verifiedRegionalHash!==contentHash)throw new Error("Civil regional checksum mismatch");
  const stocks=new Map(settlements.map(s=>[s.settlementId,new Map(s.stocks.map(value=>[value.materialId,{...value}]))]));
  const road=new Map(segments.map(s=>[s.segmentId,{...s,remainingDailyCapacityUnits:s.dailyCapacityUnits}]));
  interface MaterialLedger {beforeUnits:number;producedUnits:number;consumedUnits:number;maintenanceUnits:number;transportedUnits:number;afterUnits:number}
  interface WearLedger {beforeUnits:number;transitWearUnits:number;recoveredUnits:number}
  const ledgers=new Map<number,MaterialLedger>();
  const wear=new Map<string,WearLedger>(segments.map(s=>[s.segmentId,{beforeUnits:s.wearUnits,transitWearUnits:0,recoveredUnits:0}]));
  for(const s of settlements)for(const value of s.stocks){
    let ledger=ledgers.get(value.materialId);
    if(!ledger){ledger={beforeUnits:0,producedUnits:0,consumedUnits:0,maintenanceUnits:0,transportedUnits:0,afterUnits:0};ledgers.set(value.materialId,ledger);}
    ledger.beforeUnits=add(ledger.beforeUnits,value.units,"material opening stock");
  }
  function stockAt(settlementId:string,materialId:number):Mutable<WorldCivilStockV2>{
    const s=stocks.get(settlementId)?.get(materialId);
    if(!s)throw new Error("Unknown settlement material stock");
    return s;
  }
  function routeFor(id:string):WorldRegionalRoadV2{
    const r=routes.get(id);if(!r)throw new Error("Unknown scheduled route");return r;
  }
  const receipts:WorldCivilOperationReceiptV2[]=[];
  for(const op of operations){
    const request=op.requestedUnits;
    const ledger=ledgers.get(op.materialId);
    if(!ledger)throw new Error("Unknown scheduled material");
    let applied=0,factors:readonly WorldCivilLimitingFactorV2[]=Object.freeze([]),wearAddedUnits=0,wearRecoveredUnits=0;
    if(op.kind==="produce"||op.kind==="consume"){
      const s=stockAt(op.settlementId,op.materialId);
      const limit=limiter(request,[{factor:op.kind==="produce"?"storage":"stock",units:op.kind==="produce"?s.capacityUnits-s.units:s.units}]);
      applied=limit.applied;factors=limit.factors;
      if(op.kind==="produce"){s.units=add(s.units,applied,"produced stock");ledger.producedUnits=add(ledger.producedUnits,applied,"produced material");}
      else {s.units-=applied;ledger.consumedUnits=add(ledger.consumedUnits,applied,"consumed material");}
    }else if(op.kind==="transport"){
      const route=routeFor(op.routeId);
      if(!((route.fromSettlementId===op.fromSettlementId&&route.toSettlementId===op.toSettlementId)||
           (route.toSettlementId===op.fromSettlementId&&route.fromSettlementId===op.toSettlementId)))throw new Error("Scheduled transport endpoint mismatch");
      const from=stockAt(op.fromSettlementId,op.materialId),to=stockAt(op.toSettlementId,op.materialId);
      const limits:{factor:WorldCivilLimitingFactorV2;units:number}[]=[{factor:"stock",units:from.units},{factor:"storage",units:to.capacityUnits-to.units}];
      for(const id of route.segmentIds){
        const state=road.get(id)!;
        limits.push({factor:"route-capacity",units:state.remainingDailyCapacityUnits});
        if(state.closedByHost)limits.push({factor:"route-closed",units:0});
        const remainingWear=state.maximumWearUnits-state.wearUnits;
        limits.push({factor:"road-wear",units:remainingWear===0?0:state.wearPerTransportUnit===0?request:Number(BigInt(remainingWear)/BigInt(state.wearPerTransportUnit))});
      }
      const limit=limiter(request,limits);applied=limit.applied;factors=limit.factors;
      from.units-=applied;to.units=add(to.units,applied,"delivered stock");
      ledger.transportedUnits=add(ledger.transportedUnits,applied,"transported material");
      for(const id of route.segmentIds){
        const state=road.get(id)!,l=wear.get(id)!;
        const added=amount(applied*state.wearPerTransportUnit,"transport wear");
        state.remainingDailyCapacityUnits-=applied;
        state.wearUnits=add(state.wearUnits,added,"segment wear");
        l.transitWearUnits=add(l.transitWearUnits,added,"daily segment wear");
        wearAddedUnits=add(wearAddedUnits,added,"route wear");
      }
    }else if(op.kind==="maintain"){
      const route=routeFor(op.routeId);
      if(!route.segmentIds.includes(op.segmentId)||(route.fromSettlementId!==op.settlementId&&route.toSettlementId!==op.settlementId))throw new Error("Scheduled maintenance route mismatch");
      const state=road.get(op.segmentId)!,s=stockAt(op.settlementId,op.materialId),l=wear.get(op.segmentId)!;
      // Whole units only. Final material unit may recover less than its authored maximum.
      const needed=Number((BigInt(state.wearUnits)+BigInt(op.wearRecoveryPerUnit)-1n)/BigInt(op.wearRecoveryPerUnit));
      const limit=limiter(request,[{factor:"stock",units:s.units},{factor:"repair-need",units:needed}]);
      applied=limit.applied;factors=limit.factors;
      const possible=BigInt(applied)*BigInt(op.wearRecoveryPerUnit);
      wearRecoveredUnits=Number(possible>BigInt(state.wearUnits)?BigInt(state.wearUnits):possible);
      s.units-=applied;state.wearUnits-=wearRecoveredUnits;
      l.recoveredUnits=add(l.recoveredUnits,wearRecoveredUnits,"daily recovered wear");
      ledger.maintenanceUnits=add(ledger.maintenanceUnits,applied,"maintenance material");
    }
    receipts.push(Object.freeze({id:op.id,sequence:op.sequence,kind:op.kind,materialId:op.materialId,requestedUnits:request,appliedUnits:applied,
      unmetUnits:request-applied,limitingFactors:factors,wearAddedUnits,wearRecoveredUnits}));
  }
  const nextSettlements=settlements.map(s=>Object.freeze({settlementId:s.settlementId,stocks:Object.freeze([...stocks.get(s.settlementId)!.values()].map(value=>{
    const ledger=ledgers.get(value.materialId)!;ledger.afterUnits=add(ledger.afterUnits,value.units,"material closing stock");
    return Object.freeze(value);
  }))}));
  const nextSegments=segments.map(s=>Object.freeze(road.get(s.segmentId)!));
  const materials=[...ledgers].sort((a,b)=>a[0]-b[0]).map(([materialId,l])=>Object.freeze({
    materialId,...l,residualUnits:closure(l.beforeUnits,l.producedUnits,l.afterUnits,add(l.consumedUnits,l.maintenanceUnits,"material sinks"),"material stock"),
  }));
  const roadWear=nextSegments.map(s=>{
    const l=wear.get(s.segmentId)!;
    return Object.freeze({segmentId:s.segmentId,...l,afterUnits:s.wearUnits,
      residualUnits:closure(l.beforeUnits,l.transitWearUnits,s.wearUnits,l.recoveredUnits,"road wear")});
  });
  const next=Object.freeze({...snapshot,revision:nextRevision,worldDay:toWorldDay,settlements:Object.freeze(nextSettlements),segments:Object.freeze(nextSegments)});
  const northernSeasonIndex=Math.floor((toWorldDay%360)/90);
  return Object.freeze({schemaVersion:WORLD_CIVIL_TRANSPORT_SCHEMA_VERSION,fromWorldDay:worldDay,toWorldDay,northernSeasonIndex,
    southernSeasonIndex:(northernSeasonIndex+2)%4,inputHash,outputHash:await digest(next),snapshot:next,
    operations:Object.freeze(receipts),materials:Object.freeze(materials),roadWear:Object.freeze(roadWear)});
}
