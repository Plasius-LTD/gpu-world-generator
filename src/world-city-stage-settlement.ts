import { sha256Hex } from "./world-atlas-codec";
import {
  WORLD_CITY_PREVIEW_STAGES, hashWorldCityPreviewOccupancyV2, hashWorldCityPreviewSourceV2,
  previewWorldCityConstructionV2, snapshotWorldCityPreviewSourceV2,
  type WorldCityCellChangeV2, type WorldCityMaterialCountV2, type WorldCityPreviewInputV2,
  type WorldCityPreviewV2, type WorldCityPreviewStage, type WorldCitySourceV2,
} from "./world-city-preview";
import { VoxelMaterial, buildVoxelCollisionMesh, type VoxelCollisionMesh, type VoxelMaterialId } from "./voxels";

export const WORLD_CITY_STAGE_SETTLEMENT_SCHEMA_VERSION = 2 as const;
const ID = /^[a-z0-9][a-z0-9._-]{0,127}$/u;
const SHA = /^[a-f0-9]{64}$/u;

interface WorldCityApprovalBaseV2 {
  readonly schemaVersion: typeof WORLD_CITY_STAGE_SETTLEMENT_SCHEMA_VERSION;
  /** The authenticated host has already evaluated approval/ACL/reservation.
   * This field is a trusted internal input, not a player-supplied authorization. */
  readonly decision: "approved" | "denied" | "cancelled";
  readonly workOrderId: string;
  readonly approvalId: string;
  readonly expectedPreviewHash: string;
  readonly expectedPlanHash: string;
  readonly expectedCurrentEditRevision: number;
  readonly expectedCurrentSourceHash: string;
  readonly expectedPreviousReceiptHash: string | null;
}
export interface WorldCityStageHostApprovalV2 extends WorldCityApprovalBaseV2 {
  readonly stage: WorldCityPreviewStage;
}
export interface WorldCityRollbackHostApprovalV2 extends WorldCityApprovalBaseV2 {
  /** Only the currently selected stage is invertible by this narrow operation. */
  readonly rollbackOfReceiptHash: string;
}
export interface WorldCityStagePhysicalReceiptV2 {
  readonly schemaVersion: typeof WORLD_CITY_STAGE_SETTLEMENT_SCHEMA_VERSION;
  readonly kind: "stage" | "rollback";
  readonly worldId: "origin-shard";
  readonly atlasRevision: string;
  readonly slabId: string;
  readonly workOrderId: string;
  readonly approvalId: string;
  readonly stage: WorldCityPreviewStage;
  /** Stage ordinal 1..4, including when materializing its inverse. */
  readonly sequence: number;
  readonly previewHash: string;
  readonly planHash: string;
  readonly originalSourceHash: string;
  readonly previousReceiptHash: string | null;
  readonly rollbackOfReceiptHash: string | null;
  readonly beforeEditRevision: number;
  readonly afterEditRevision: number;
  readonly beforeSourceHash: string;
  readonly afterSourceHash: string;
  readonly beforeOccupancyHash: string;
  readonly afterOccupancyHash: string;
  readonly beforeCollisionHash: string;
  readonly afterCollisionHash: string;
  readonly cellChanges: readonly WorldCityCellChangeV2[];
  /** Physical cell transfers only, not consumed inventory, salvage or fees. */
  readonly removed: readonly WorldCityMaterialCountV2[];
  readonly installed: readonly WorldCityMaterialCountV2[];
  readonly receiptHash: string;
}
interface WorldCitySettlementContextV2 {
  /** Immutable original host-owned plan and source; all preceding stages replay from it. */
  readonly previewInput: WorldCityPreviewInputV2;
  /** Current trusted physical slab and edit revision supplied by the host. */
  readonly currentSource: WorldCitySourceV2;
  /** The authenticated host's selected, immutable stage receipts, not client history. */
  readonly selectedReceipts: readonly WorldCityStagePhysicalReceiptV2[];
}
export interface WorldCityStageSettlementInputV2 extends WorldCitySettlementContextV2 {
  readonly approval: WorldCityStageHostApprovalV2;
}
export interface WorldCityStageRollbackInputV2 extends WorldCitySettlementContextV2 {
  readonly approval: WorldCityRollbackHostApprovalV2;
}
export interface WorldCityStageCandidateV2 {
  readonly receipt: WorldCityStagePhysicalReceiptV2;
  /** Disposable, newly copied resulting slab. Host must CAS against the receipt. */
  readonly source: WorldCitySourceV2;
  readonly collision: VoxelCollisionMesh;
}
interface ReplayContext {
  readonly preview: WorldCityPreviewV2;
  readonly current: WorldCitySourceV2;
  readonly selected: readonly WorldCityStagePhysicalReceiptV2[];
}
function assertToken(value: string, pattern: RegExp, label: string): void {
  if (typeof value !== "string" || !pattern.test(value)) throw new Error("Invalid " + label);
}
function assertRevision(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid city settlement revision");
}
async function digest(value: unknown): Promise<string> {
  return sha256Hex(new TextEncoder().encode(JSON.stringify(value)));
}
function verifyApproval(approval: WorldCityApprovalBaseV2): void {
  if (approval.schemaVersion !== 2 || approval.decision !== "approved") throw new Error("City stage requires approved host decision");
  assertToken(approval.workOrderId, ID, "work order ID");
  assertToken(approval.approvalId, ID, "approval ID");
  assertToken(approval.expectedPreviewHash, SHA, "preview hash");
  assertToken(approval.expectedPlanHash, SHA, "plan hash");
  assertToken(approval.expectedCurrentSourceHash, SHA, "current source hash");
  if (approval.expectedPreviousReceiptHash !== null) assertToken(approval.expectedPreviousReceiptHash, SHA, "previous receipt hash");
  assertRevision(approval.expectedCurrentEditRevision);
}
/** Compare the complete fixed/bounded expected receipt, not just a claimed hash.
 * Untrusted extra fields, oversized arrays and nonmatching primitive data fail. */
function sameExact(expected: unknown, supplied: unknown): boolean {
  if (typeof expected !== "object" || expected === null) return expected === supplied;
  if (typeof supplied !== "object" || supplied === null) return false;
  if (Array.isArray(expected)) {
    return Array.isArray(supplied) && supplied.length === expected.length &&
      Object.keys(supplied).length === expected.length &&
      expected.every((value, i) => Object.hasOwn(supplied, i) && sameExact(value, supplied[i]));
  }
  if (Array.isArray(supplied)) return false;
  const a = expected as Record<string, unknown>, b = supplied as Record<string, unknown>;
  const keys = Object.keys(a);
  return Object.keys(b).length === keys.length && keys.every(key => Object.hasOwn(b, key) && sameExact(a[key], b[key]));
}
function assertReceipt(expected: WorldCityStagePhysicalReceiptV2, supplied: unknown): void {
  if (!sameExact(expected, supplied)) throw new Error("City stage receipt mismatch");
}
function summarize(changes: readonly WorldCityCellChangeV2[], which: "beforeMaterialId" | "afterMaterialId", volume: number): readonly WorldCityMaterialCountV2[] {
  const counts = new Map<VoxelMaterialId, number>();
  for (const change of changes) {
    const materialId = change[which];
    if (materialId !== VoxelMaterial.Air) counts.set(materialId, (counts.get(materialId) ?? 0) + 1);
  }
  return Object.freeze([...counts].sort((a,b) => a[0]-b[0]).map(([materialId,cells]) => Object.freeze({materialId,cells,volumeM3:cells*volume})));
}
function applyChanges(source: WorldCitySourceV2, changes: readonly WorldCityCellChangeV2[]): WorldCitySourceV2 {
  const next = snapshotWorldCityPreviewSourceV2(source);
  const {sizeX,sizeY,sizeZ} = next.chunk.spec;
  const touched = new Set<number>();
  for (const change of changes) {
    const {x,y,z} = change;
    const index = x + sizeX * (z + sizeZ * y);
    if (!Number.isSafeInteger(x)||!Number.isSafeInteger(y)||!Number.isSafeInteger(z)||
        x<1||x>=sizeX-1||z<1||z>=sizeZ-1||y<0||y>=sizeY||touched.has(index)||
        next.editableMask[index]!==1||next.chunk.density[index]!==change.beforeDensity||
        next.chunk.materials[index]!==change.beforeMaterialId) throw new Error("City stage cell no longer matches approved physical delta");
    touched.add(index);
    next.chunk.density[index] = change.afterDensity;
    next.chunk.materials[index] = change.afterMaterialId;
  }
  const editRevision = source.editRevision + 1;
  assertRevision(editRevision);
  return Object.freeze({...next,editRevision});
}
async function candidate(
  preview: WorldCityPreviewV2, source: WorldCitySourceV2,
  workOrderId: string, approvalId: string, stage: WorldCityPreviewStage, sequence: number,
  previousReceiptHash: string | null, rollbackOfReceiptHash: string | null,
  changes: readonly WorldCityCellChangeV2[], expectedOccupancyHash: string,
): Promise<WorldCityStageCandidateV2> {
  const after = applyChanges(source, changes);
  const beforeOccupancyHash = await hashWorldCityPreviewOccupancyV2(source);
  const afterOccupancyHash = await hashWorldCityPreviewOccupancyV2(after);
  if (afterOccupancyHash !== expectedOccupancyHash) throw new Error("City stage occupancy replay mismatch");
  const beforeCollision = buildVoxelCollisionMesh(source.chunk), collision = buildVoxelCollisionMesh(after.chunk);
  const {cx,cy,cz} = source.chunk.key;
  const payload = {
    schemaVersion: WORLD_CITY_STAGE_SETTLEMENT_SCHEMA_VERSION,
    kind: rollbackOfReceiptHash === null ? "stage" as const : "rollback" as const,
    worldId: source.worldId, atlasRevision: source.atlasRevision, slabId: `${cx}:${cy}:${cz}`,
    workOrderId, approvalId, stage, sequence, previewHash: preview.previewHash, planHash: preview.planHash,
    originalSourceHash: preview.sourceHash, previousReceiptHash, rollbackOfReceiptHash,
    beforeEditRevision: source.editRevision, afterEditRevision: after.editRevision,
    beforeSourceHash: await hashWorldCityPreviewSourceV2(source),
    afterSourceHash: await hashWorldCityPreviewSourceV2(after),
    beforeOccupancyHash, afterOccupancyHash,
    beforeCollisionHash: await digest(beforeCollision), afterCollisionHash: await digest(collision),
    cellChanges: changes, removed: summarize(changes,"beforeMaterialId",source.chunk.spec.voxelSize**3),
    installed: summarize(changes,"afterMaterialId",source.chunk.spec.voxelSize**3),
  };
  return Object.freeze({receipt:Object.freeze({...payload,receiptHash:await digest(payload)}),source:after,collision});
}
async function replayContext(
  input: WorldCitySettlementContextV2,
  approval: WorldCityApprovalBaseV2,
  expectedCount: number,
): Promise<ReplayContext> {
  verifyApproval(approval);
  if (!Array.isArray(input.selectedReceipts) || input.selectedReceipts.length !== expectedCount ||
      expectedCount<0 || expectedCount>WORLD_CITY_PREVIEW_STAGES.length) throw new Error("City stage selected chain length mismatch");
  const supplied = input.selectedReceipts.slice();
  const base = snapshotWorldCityPreviewSourceV2(input.previewInput.source);
  const current = snapshotWorldCityPreviewSourceV2(input.currentSource);
  const preview = await previewWorldCityConstructionV2({...input.previewInput,source:base});
  if (preview.previewHash !== approval.expectedPreviewHash || preview.planHash !== approval.expectedPlanHash) throw new Error("City stage approval preview mismatch");
  const maxRevision = base.editRevision + expectedCount + 1;
  assertRevision(maxRevision);
  if (current.editRevision !== approval.expectedCurrentEditRevision || current.editRevision !== base.editRevision + expectedCount)
    throw new Error("Stale city stage current revision");
  const currentHash = await hashWorldCityPreviewSourceV2(current);
  if (currentHash !== approval.expectedCurrentSourceHash) throw new Error("Stale city stage current source hash");
  let prior = base, previous: string | null = null;
  const selected: WorldCityStagePhysicalReceiptV2[] = [];
  const approvalIds = new Set<string>();
  for (let i=0;i<supplied.length;i++) {
    const receipt = supplied[i]!, issued = receipt?.approvalId;
    assertToken(issued, ID, "selected approval ID");
    if (approvalIds.has(issued)) throw new Error("Duplicate city stage approval identity");
    approvalIds.add(issued);
    const stage = preview.stages[i]!;
    const actual = await candidate(preview,prior,approval.workOrderId,issued,stage.stage,i+1,previous,null,stage.cellChanges,stage.occupancyHash);
    assertReceipt(actual.receipt,receipt);
    selected.push(actual.receipt);
    previous=actual.receipt.receiptHash;
    prior=actual.source;
  }
  if (approvalIds.has(approval.approvalId)) throw new Error("Duplicate city stage approval identity");
  if (approval.expectedPreviousReceiptHash !== previous) throw new Error("City stage prior receipt mismatch");
  if (await hashWorldCityPreviewSourceV2(prior) !== currentHash) throw new Error("Current city slab differs from selected physical replay");
  return {preview,current,selected};
}

/** Prepare only the next stage for an already authenticated, host-approved
 * order. It is a pure disposable candidate; host CAS/ledger selection remains
 * the only commit. Repeating the same snapshot returns the same receipt. */
export async function prepareWorldCityStageSettlementV2(input: WorldCityStageSettlementInputV2): Promise<WorldCityStageCandidateV2> {
  const approval = {...input.approval};
  const index = WORLD_CITY_PREVIEW_STAGES.indexOf(approval.stage);
  if (index<0) throw new Error("Invalid city settlement stage");
  const replay = await replayContext(input,approval,index);
  const stage = replay.preview.stages[index]!;
  return candidate(replay.preview,replay.current,approval.workOrderId,approval.approvalId,stage.stage,index+1,
    approval.expectedPreviousReceiptHash,null,stage.cellChanges,stage.occupancyHash);
}

/** Recompute under the current trusted slab; the caller must use this
 * returned candidate rather than accepting receipt-supplied typed buffers. */
export async function revalidateWorldCityStageSettlementV2(input: WorldCityStageSettlementInputV2, receipt: unknown): Promise<WorldCityStageCandidateV2> {
  const actual=await prepareWorldCityStageSettlementV2(input);
  assertReceipt(actual.receipt,receipt);
  return actual;
}

/** Explicit approved inverse of the currently selected stage only. Advances
 * the physical edit revision; no refund, salvage, history erase or continuation
 * of the old plan is inferred. A subsequent work order needs a new preview. */
export async function prepareWorldCityStageRollbackV2(input: WorldCityStageRollbackInputV2): Promise<WorldCityStageCandidateV2> {
  const approval={...input.approval};
  assertToken(approval.rollbackOfReceiptHash,SHA,"rollback receipt hash");
  if (!Array.isArray(input.selectedReceipts) || input.selectedReceipts.length<1) throw new Error("City rollback requires selected stage");
  const replay=await replayContext(input,approval,input.selectedReceipts.length);
  const selected=replay.selected.at(-1)!;
  if (approval.rollbackOfReceiptHash!==selected.receiptHash) throw new Error("City rollback must target currently selected stage");
  const changes=Object.freeze(selected.cellChanges.map(change=>Object.freeze({
    x:change.x,y:change.y,z:change.z,beforeMaterialId:change.afterMaterialId,afterMaterialId:change.beforeMaterialId,
    beforeDensity:change.afterDensity,afterDensity:change.beforeDensity,
  })));
  const actual=await candidate(replay.preview,replay.current,approval.workOrderId,approval.approvalId,selected.stage,selected.sequence,
    selected.receiptHash,selected.receiptHash,changes,selected.beforeOccupancyHash);
  if (actual.receipt.afterCollisionHash!==selected.beforeCollisionHash) throw new Error("City rollback collision replay mismatch");
  return actual;
}
export async function revalidateWorldCityStageRollbackV2(input: WorldCityStageRollbackInputV2, receipt: unknown): Promise<WorldCityStageCandidateV2> {
  const actual=await prepareWorldCityStageRollbackV2(input);
  assertReceipt(actual.receipt,receipt);
  return actual;
}
