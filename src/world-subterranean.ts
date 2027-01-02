import { sha256Hex } from "./world-atlas-codec";
import {
  ORIGIN_SHARD_ATLAS_SPEC,
  WORLD_BEDROCK_IDS,
  worldPositionToWorldAddress,
  type WorldBedrockId,
  type WorldLocalZoneAddress,
  type WorldTileKey,
} from "./world-atlas-contracts";

export const WORLD_SUBTERRANEAN_SCHEMA_VERSION = 2 as const;
export const WORLD_SUBTERRANEAN_CELL_SIZE_M = Object.freeze({ horizontal: 10, vertical: 4 } as const);
export const MAX_WORLD_SUBTERRANEAN_CELLS = 16_384 as const;

const { widthM, heightM, minYM, maxYM, slabHeightM } = ORIGIN_SHARD_ATLAS_SPEC;
const H = WORLD_SUBTERRANEAN_CELL_SIZE_M.horizontal;
const V = WORLD_SUBTERRANEAN_CELL_SIZE_M.vertical;
const X = widthM / H;
const Z = heightM / H;
const Y = (maxYM - minYM) / V;
const TOKEN = /^[a-z0-9][a-z0-9._-]{0,127}$/u;
const SHA = /^[a-f0-9]{64}$/u;

export interface WorldSubterraneanCellAddressV2 {
  /** Canonical ten-metre horizontal cell indices; X wraps only during adjacency. */
  readonly x: number;
  readonly z: number;
  /** Four-metre vertical index from the pinned world's minimum elevation. */
  readonly y: number;
}

/** Explicit trusted geology samples, not player edits or invented underground stock. */
export interface WorldSubterraneanGeologyCellV2 {
  readonly address: WorldSubterraneanCellAddressV2;
  readonly surfaceElevationM: number;
  readonly bedrock: WorldBedrockId;
  readonly faultPermille: number;
  readonly karstPermille: number;
  readonly volcanicPermille: number;
  /** Null means no groundwater evidence; otherwise explicit hydraulic head. */
  readonly waterTableElevationM: number | null;
  readonly supportPermille: number;
  /** Approved material profile IDs supplied by the host; no deposit quantity is inferred. */
  readonly depositMaterialIds: readonly number[];
}

export interface WorldSubterraneanBakeInputV2 {
  readonly schemaVersion: typeof WORLD_SUBTERRANEAN_SCHEMA_VERSION;
  readonly worldId: "origin-shard";
  readonly atlasRevision: string;
  readonly generatorVersion: string;
  readonly geologySeed: number;
  readonly geologyHash: string;
  /** Bounded authored qualification policy (not universal natural constants). */
  readonly minimumFormationPermille: number;
  readonly minimumSupportPermille: number;
  readonly cells: readonly WorldSubterraneanGeologyCellV2[];
}

export interface WorldSubterraneanNodeV2 {
  readonly id: string;
  readonly address: WorldSubterraneanCellAddressV2;
  readonly owner: WorldLocalZoneAddress;
  readonly slabY: number;
  readonly kind: "entrance" | "chamber" | "passage";
  readonly formationPermille: number;
  readonly supportPermille: number;
  readonly requiresSupport: boolean;
  readonly bedrock: WorldBedrockId;
  readonly waterHeadM: number | null;
  /** Potential pooling location, not an amount or an authoritative stock. */
  readonly chaosPooling: boolean;
  readonly depositMaterialIds: readonly number[];
}

export interface WorldSubterraneanEdgeV2 {
  readonly id: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  /** Canonical owner follows the lexically smaller endpoint. */
  readonly ownerTile: WorldTileKey;
  readonly crossesWrappedSeam: boolean;
  readonly waterFromNodeId: string | null;
  readonly waterToNodeId: string | null;
}

export interface WorldSubterraneanComponentV2 {
  readonly id: string;
  readonly nodeIds: readonly string[];
  readonly entranceIds: readonly string[];
  /** No entrance in the supplied samples; not a claim about unbaked geology. */
  readonly sealedInSample: boolean;
}

/** A destination tile needs its owned records and explicit foreign endpoint references. */
export interface WorldSubterraneanTileIndexV2 {
  readonly tile: WorldTileKey;
  readonly ownedNodeIds: readonly string[];
  readonly ownedEdgeIds: readonly string[];
  readonly crossTileEdgeIds: readonly string[];
  readonly referencedNodeIds: readonly string[];
}

export interface WorldSubterraneanIndexV2 {
  readonly schemaVersion: typeof WORLD_SUBTERRANEAN_SCHEMA_VERSION;
  readonly worldId: "origin-shard";
  readonly atlasRevision: string;
  readonly generatorVersion: string;
  readonly geologySeed: number;
  readonly geologyHash: string;
  readonly inputHash: string;
  readonly contentHash: string;
  readonly nodes: readonly WorldSubterraneanNodeV2[];
  readonly edges: readonly WorldSubterraneanEdgeV2[];
  readonly components: readonly WorldSubterraneanComponentV2[];
  readonly tiles: readonly WorldSubterraneanTileIndexV2[];
}

const lexical = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
function boundedInt(value: number, min: number, max: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`Invalid ${name}`);
  return value === 0 ? 0 : value;
}
function token(value: string, name: string, pattern: RegExp = TOKEN): string {
  if (typeof value !== "string" || !pattern.test(value)) throw new Error(`Invalid ${name}`);
  return value;
}
function cellId(a: WorldSubterraneanCellAddressV2): string {
  return `cave-${a.x}-${a.z}-${a.y}`;
}
function bottomY(a: WorldSubterraneanCellAddressV2): number { return minYM + a.y * V; }
function normalizeCell(cell: WorldSubterraneanGeologyCellV2): WorldSubterraneanGeologyCellV2 {
  if (!cell || !cell.address || !Array.isArray(cell.depositMaterialIds)) throw new Error("Invalid geology cell");
  const address = Object.freeze({
    x: boundedInt(cell.address.x, 0, X - 1, "cell x"),
    z: boundedInt(cell.address.z, 0, Z - 1, "cell z"),
    y: boundedInt(cell.address.y, 0, Y - 1, "cell y"),
  });
  if (!WORLD_BEDROCK_IDS.includes(cell.bedrock)) throw new Error("Invalid bedrock");
  if (cell.depositMaterialIds.length > 32) throw new Error("Too many deposit profiles");
  const depositMaterialIds = cell.depositMaterialIds.map(id => boundedInt(id, 1, 65_535, "deposit material ID")).sort((a, b) => a - b);
  if (new Set(depositMaterialIds).size !== depositMaterialIds.length) throw new Error("Duplicate deposit profile");
  return Object.freeze({
    address,
    surfaceElevationM: boundedInt(cell.surfaceElevationM, minYM, maxYM, "surface elevation"),
    bedrock: cell.bedrock,
    faultPermille: boundedInt(cell.faultPermille, 0, 1_000, "fault"),
    karstPermille: boundedInt(cell.karstPermille, 0, 1_000, "karst"),
    volcanicPermille: boundedInt(cell.volcanicPermille, 0, 1_000, "volcanic"),
    waterTableElevationM: cell.waterTableElevationM === null ? null :
      boundedInt(cell.waterTableElevationM, minYM, maxYM, "groundwater head"),
    supportPermille: boundedInt(cell.supportPermille, 0, 1_000, "support"),
    depositMaterialIds: Object.freeze(depositMaterialIds),
  });
}
function adjacent(a: WorldSubterraneanCellAddressV2): WorldSubterraneanCellAddressV2[] {
  const neighbours = [
    { ...a, x: (a.x + X - 1) % X }, { ...a, x: (a.x + 1) % X },
    { ...a, z: a.z - 1 }, { ...a, z: a.z + 1 },
    { ...a, y: a.y - 1 }, { ...a, y: a.y + 1 },
  ];
  return neighbours.filter(n => n.z >= 0 && n.z < Z && n.y >= 0 && n.y < Y);
}
function addressOwner(a: WorldSubterraneanCellAddressV2): WorldLocalZoneAddress {
  const local = worldPositionToWorldAddress(a.x * H + H / 2, a.z * H + H / 2).localZone;
  const tile = Object.freeze(local.zone.tile);
  const zone = Object.freeze({ ...local.zone, tile });
  return Object.freeze({ ...local, zone });
}
function waterHead(cell: WorldSubterraneanGeologyCellV2): number | null {
  return cell.waterTableElevationM !== null && cell.waterTableElevationM > bottomY(cell.address) ?
    cell.waterTableElevationM : null;
}
function formation(cell: WorldSubterraneanGeologyCellV2): number {
  const karst = cell.bedrock === "limestone" ? cell.karstPermille : 0;
  const volcanic = cell.bedrock === "basalt" ? cell.volcanicPermille : 0;
  const structural = Math.max(cell.faultPermille, karst, volcanic);
  // Groundwater can enhance a geological precursor, never create one alone.
  if (structural === 0) return 0;
  return Math.min(1_000, structural + (waterHead(cell) === null ? 0 : Math.floor(structural / 4)));
}
async function digest(value: unknown): Promise<string> {
  return sha256Hex(new TextEncoder().encode(JSON.stringify(value)));
}

/**
 * Bake a finite sparse geological graph from explicit pinned samples. Missing
 * cells are not presumed open. Geometry/collisions/stock materialization are
 * intentionally outside this index; the host owns admission and world state.
 */
export async function bakeWorldSubterraneanIndexV2(input: WorldSubterraneanBakeInputV2): Promise<WorldSubterraneanIndexV2> {
  if (input.schemaVersion !== WORLD_SUBTERRANEAN_SCHEMA_VERSION || input.worldId !== "origin-shard") {
    throw new Error("Unsupported subterranean schema or world");
  }
  const identity = {
    schemaVersion: WORLD_SUBTERRANEAN_SCHEMA_VERSION,
    worldId: input.worldId,
    atlasRevision: token(input.atlasRevision, "atlas revision"),
    generatorVersion: token(input.generatorVersion, "generator version"),
    geologySeed: boundedInt(input.geologySeed, 0, 0xffffffff, "geology seed"),
    geologyHash: token(input.geologyHash, "geology hash", SHA),
  };
  const minimumFormationPermille = boundedInt(input.minimumFormationPermille, 1, 1_000, "formation threshold");
  const minimumSupportPermille = boundedInt(input.minimumSupportPermille, 0, 1_000, "support threshold");
  if (!Array.isArray(input.cells) || input.cells.length < 1 || input.cells.length > MAX_WORLD_SUBTERRANEAN_CELLS) {
    throw new Error("Invalid geology cell count");
  }
  const cells = input.cells.map(normalizeCell).sort((a,b) => lexical(cellId(a.address), cellId(b.address)));
  if (new Set(cells.map(c => cellId(c.address))).size !== cells.length) throw new Error("Duplicate geology cell");
  const candidates = new Map(cells.filter(c =>
    bottomY(c.address) < c.surfaceElevationM && formation(c) >= minimumFormationPermille
  ).map(c => [cellId(c.address), c]));
  const neighbours = new Map<string, readonly string[]>();
  for (const [id, cell] of candidates) {
    neighbours.set(id, adjacent(cell.address).map(cellId).filter(next => candidates.has(next)).sort(lexical));
  }
  const nodes = [...candidates].map(([id, cell]): WorldSubterraneanNodeV2 => {
    const head = waterHead(cell);
    const linked = neighbours.get(id)!;
    const hasLowerWetNeighbour = head !== null && linked.some(next => {
      const other = waterHead(candidates.get(next)!);
      return other !== null && other < head;
    });
    const entrance = cell.surfaceElevationM <= bottomY(cell.address) + V;
    return Object.freeze({
      id,
      address: cell.address,
      owner: addressOwner(cell.address),
      slabY: Math.floor(bottomY(cell.address) / slabHeightM),
      kind: entrance ? "entrance" : linked.length === 2 ? "passage" : "chamber",
      formationPermille: formation(cell),
      supportPermille: cell.supportPermille,
      requiresSupport: cell.supportPermille < minimumSupportPermille,
      bedrock: cell.bedrock,
      waterHeadM: head,
      chaosPooling: head !== null && !hasLowerWetNeighbour,
      depositMaterialIds: cell.depositMaterialIds,
    });
  });
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const edges: WorldSubterraneanEdgeV2[] = [];
  for (const node of nodes) {
    for (const next of neighbours.get(node.id)!) {
      if (lexical(node.id, next) >= 0) continue;
      const other = nodeMap.get(next)!;
      const a = node.waterHeadM;
      const b = other.waterHeadM;
      const downhill = a !== null && b !== null && a !== b;
      const first = downhill && a! > b! ? node.id : other.id;
      edges.push(Object.freeze({
        id: `edge-${node.id}-${next}`,
        fromNodeId: node.id,
        toNodeId: next,
        ownerTile: node.owner.zone.tile,
        crossesWrappedSeam: Math.abs(node.address.x - other.address.x) === X - 1,
        waterFromNodeId: downhill ? first : null,
        waterToNodeId: downhill ? (first === node.id ? next : node.id) : null,
      }));
    }
  }
  const visited = new Set<string>();
  const components: WorldSubterraneanComponentV2[] = [];
  for (const node of nodes) {
    if (visited.has(node.id)) continue;
    const ids = [node.id];
    visited.add(node.id);
    for (let i = 0; i < ids.length; i++) {
      for (const neighbour of neighbours.get(ids[i]!)!) {
        if (!visited.has(neighbour)) { visited.add(neighbour); ids.push(neighbour); }
      }
    }
    ids.sort(lexical);
    const entranceIds = ids.filter(id => nodeMap.get(id)!.kind === "entrance");
    components.push(Object.freeze({
      id: `component-${ids[0]}`,
      nodeIds: Object.freeze(ids),
      entranceIds: Object.freeze(entranceIds),
      sealedInSample: entranceIds.length === 0,
    }));
  }
  const tileKey = (tile: WorldTileKey): string => `${tile.tx}:${tile.tz}`;
  interface TileRecords {
    tile: WorldTileKey;
    ownedNodeIds: string[];
    ownedEdgeIds: string[];
    crossTileEdgeIds: string[];
    referencedNodeIds: Set<string>;
  }
  const tileRecords = new Map<string, TileRecords>();
  for (const node of nodes) {
    const tile = node.owner.zone.tile;
    const key = tileKey(tile);
    let record = tileRecords.get(key);
    if (!record) {
      record = { tile, ownedNodeIds: [], ownedEdgeIds: [], crossTileEdgeIds: [], referencedNodeIds: new Set() };
      tileRecords.set(key, record);
    }
    record.ownedNodeIds.push(node.id);
  }
  for (const edge of edges) {
    const from = tileRecords.get(tileKey(nodeMap.get(edge.fromNodeId)!.owner.zone.tile))!;
    const to = tileRecords.get(tileKey(nodeMap.get(edge.toNodeId)!.owner.zone.tile))!;
    from.ownedEdgeIds.push(edge.id);
    if (from !== to) {
      from.crossTileEdgeIds.push(edge.id);
      to.crossTileEdgeIds.push(edge.id);
      from.referencedNodeIds.add(edge.toNodeId);
      to.referencedNodeIds.add(edge.fromNodeId);
    }
  }
  const tiles = [...tileRecords.values()].sort((a,b) => a.tile.tz - b.tile.tz || a.tile.tx - b.tile.tx).map(record =>
    Object.freeze({
      tile: record.tile,
      ownedNodeIds: Object.freeze(record.ownedNodeIds.sort(lexical)),
      ownedEdgeIds: Object.freeze(record.ownedEdgeIds.sort(lexical)),
      crossTileEdgeIds: Object.freeze(record.crossTileEdgeIds.sort(lexical)),
      referencedNodeIds: Object.freeze([...record.referencedNodeIds].sort(lexical)),
    })
  );
  const inputHash = await digest({ ...identity, minimumFormationPermille, minimumSupportPermille, cells });
  const payload = {
    ...identity,
    inputHash,
    nodes: Object.freeze(nodes),
    edges: Object.freeze(edges),
    components: Object.freeze(components),
    tiles: Object.freeze(tiles),
  };
  return Object.freeze({ ...payload, contentHash: await digest(payload) });
}
