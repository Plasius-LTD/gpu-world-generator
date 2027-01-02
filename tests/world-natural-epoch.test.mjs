import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceWorldNaturalEpoch,
  solveWorldHydrologyChaosCatchment,
  WORLD_NATURAL_EPOCH_SCHEMA_VERSION,
  MAX_WORLD_CATCHMENT_NODES,
} from "../dist/index.js";

const outlet = Object.freeze({
  id: "ocean", kind: "outlet", downstreamNodeId: null,
  waterLitres: 0, snowWaterEquivalentLitres: 0, chaosUnits: 0,
  retainedWaterLitres: 0, storageLimitLitres: 0,
  dailyDischargeCapacityLitres: 0, remainingDischargeLitres: 0,
  poolAreaSquareMetres: null,
});
const source = {
  id: "ridge", kind: "channel", downstreamNodeId: "lake",
  waterLitres: 100, snowWaterEquivalentLitres: 5, chaosUnits: 50,
  retainedWaterLitres: 0, storageLimitLitres: 10_000,
  dailyDischargeCapacityLitres: 40, remainingDischargeLitres: 40,
  poolAreaSquareMetres: null,
};
const lake = {
  id: "lake", kind: "lake", downstreamNodeId: "ocean",
  waterLitres: 20, snowWaterEquivalentLitres: 5, chaosUnits: 10,
  retainedWaterLitres: 50, storageLimitLitres: 10_000,
  dailyDischargeCapacityLitres: 25, remainingDischargeLitres: 25,
  poolAreaSquareMetres: 10,
};
const fixture = (nodes = [source, lake, outlet]) => ({
  schemaVersion: 2, worldId: "origin-shard", atlasRevision: "fixture-living-v2", catchmentId: "ridge-to-sea",
  revision: 4, worldDay: 89,
  nodes: nodes.map(node => ({ ...node })),
});
const weather = [
  { nodeId: "ridge", precipitationLitres: 10, airTemperatureMilliC: -2000, meltLimitLitres: 20 },
  { nodeId: "lake", precipitationLitres: 20, airTemperatureMilliC: 8000, meltLimitLitres: 3 },
];
const node = (result, id) => result.snapshot.nodes.find(node => node.id === id);
const request = (snapshot) => ({ snapshot, expectedRevision: snapshot.revision,
  expectedAtlasRevision: snapshot.atlasRevision, expectedCatchmentId: snapshot.catchmentId });
const solve = (snapshot) => solveWorldHydrologyChaosCatchment(request(snapshot));
const advance = (snapshot, forcing = weather) => advanceWorldNaturalEpoch({
  ...request(snapshot), toWorldDay: snapshot.worldDay + 1, weather: forcing,
});

test("routes conserved water and chaos through a real bounded pooling graph, consumes discharge budget", async () => {
  assert.equal(WORLD_NATURAL_EPOCH_SCHEMA_VERSION, 2);
  assert.ok(MAX_WORLD_CATCHMENT_NODES >= 3);
  const snapshot = fixture();
  const original = structuredClone(snapshot);
  const first = await solve(snapshot);
  assert.deepEqual(snapshot, original);
  assert.equal(first.snapshot.revision, 5);
  assert.equal(first.snapshot.worldDay, 89);
  assert.equal(node(first, "ridge").waterLitres, 60);
  assert.equal(node(first, "ridge").chaosUnits, 30);
  assert.equal(node(first, "ridge").remainingDischargeLitres, 0);
  assert.equal(node(first, "lake").waterLitres, 50);
  assert.equal(node(first, "lake").chaosUnits, 25);
  assert.equal(node(first, "lake").remainingDischargeLitres, 15);
  assert.deepEqual(first.pools, [{ nodeId: "lake", waterDepthMm: 5 }]);
  assert.equal(first.water.exportedLitres, 10);
  assert.equal(first.chaos.exportedUnits, 5);
  assert.equal(first.water.beforeLitres, 130);
  assert.equal(first.water.afterLitres, 120);
  assert.equal(first.water.residualLitres, 0);
  assert.equal(first.chaos.residualUnits, 0);
  const second = await solve(first.snapshot);
  assert.equal(second.water.exportedLitres, 0);
  assert.equal(second.chaos.exportedUnits, 0);
  assert.deepEqual(second.snapshot.nodes, first.snapshot.nodes);
  assert.ok(Object.isFrozen(first.snapshot.nodes));
  assert.ok(Object.isFrozen(first.snapshot.nodes[0]));
});

test("a blocked connection retains water/chaos while a connected route disperses it through an explicit outlet", async () => {
  const blocked = await solve(fixture([{ ...source, dailyDischargeCapacityLitres: 0, remainingDischargeLitres: 0 }, lake, outlet]));
  const connected = await solve(fixture());
  assert.equal(node(blocked, "ridge").waterLitres, 100);
  assert.equal(node(blocked, "ridge").chaosUnits, 50);
  assert.equal(blocked.chaos.exportedUnits, 0);
  assert.ok(connected.chaos.exportedUnits > 0);
  assert.equal(blocked.water.residualLitres, 0);
  assert.equal(blocked.chaos.residualUnits, 0);
});

test("a daily epoch applies trusted cold snowfall and bounded thaw, resets flow budget, switches opposite seasons", async () => {
  const snapshot = (await solve(fixture())).snapshot;
  const result = await advance(snapshot);
  assert.equal(result.snapshot.worldDay, 90);
  assert.equal(result.snapshot.revision, 6);
  assert.equal(result.northernSeasonIndex, 1);
  assert.equal(result.southernSeasonIndex, 3);
  assert.equal(node(result, "ridge").snowWaterEquivalentLitres, 15);
  assert.equal(node(result, "lake").snowWaterEquivalentLitres, 2);
  assert.equal(node(result, "ridge").waterLitres, 20);
  assert.equal(result.water.precipitationLitres, 30);
  assert.equal(result.water.beforeLitres + 30, result.water.afterLitres + result.water.exportedLitres);
  assert.equal(result.chaos.beforeUnits, result.chaos.afterUnits + result.chaos.exportedUnits);
  assert.deepEqual(result.weather.map(({ nodeId, snowfallLitres, meltLitres }) => ({ nodeId, snowfallLitres, meltLitres })), [
    { nodeId: "lake", snowfallLitres: 0, meltLitres: 3 },
    { nodeId: "ridge", snowfallLitres: 10, meltLitres: 0 },
  ]);
});

test("canonical graph and forcing order yield the same SHA-256 replay receipt; altered forcing has a distinct input hash", async () => {
  const a = await advance(fixture());
  const b = await advance(fixture([outlet, source, lake]), [...weather].reverse());
  assert.deepEqual(a, b);
  assert.match(a.inputHash, /^[a-f0-9]{64}$/u);
  assert.match(a.outputHash, /^[a-f0-9]{64}$/u);
  const mutated = await advance(fixture(), [{ ...weather[0], precipitationLitres: 11 }, weather[1]]);
  assert.notEqual(mutated.inputHash, a.inputHash);
  assert.notEqual(mutated.outputHash, a.outputHash);
  await assert.rejects(() => solveWorldHydrologyChaosCatchment({ ...request(a.snapshot), expectedRevision: 4 }), /revision/i);
  await assert.rejects(() => advanceWorldNaturalEpoch({ ...request(a.snapshot), toWorldDay: 92, weather }), /world day/i);
  await assert.rejects(() => solveWorldHydrologyChaosCatchment({ ...request(a.snapshot), expectedAtlasRevision: "other-atlas" }), /identity mismatch/i);
  await assert.rejects(() => solveWorldHydrologyChaosCatchment({ ...request(a.snapshot), expectedCatchmentId: "other-catchment" }), /identity mismatch/i);
});

test("fails closed on invalid graph, dimensions, accounting overflow, stale identity or invalid forcing", async () => {
  const badNodes = [
    [source, { ...lake, downstreamNodeId: "ridge" }, outlet], // cycle
    [source, { ...lake, downstreamNodeId: "missing" }, outlet],
    [source, { ...lake, downstreamNodeId: null }, outlet],
    [source, lake, { ...outlet, downstreamNodeId: "ridge" }],
    [source, lake, { ...outlet, waterLitres: 1 }],
    [source, lake, { ...outlet, chaosUnits: 1 }],
    [source, lake, { ...outlet, snowWaterEquivalentLitres: 1 }],
    [source, lake, { ...outlet, id: "lake" }],
    [source, lake, outlet, { ...outlet, id: "other-ocean" }],
    [{ ...source, kind: "invented" }, lake, outlet],
    [{ ...source, id: "**" }, lake, outlet],
    [{ ...source, waterLitres: -1 }, lake, outlet],
    [{ ...source, waterLitres: 1.25 }, lake, outlet],
    [{ ...source, remainingDischargeLitres: 41 }, lake, outlet],
    [{ ...source, retainedWaterLitres: 1 }, lake, outlet],
    [{ ...source, storageLimitLitres: 1 }, lake, outlet],
    [{ ...source, poolAreaSquareMetres: 1 }, lake, outlet],
    [source, { ...lake, poolAreaSquareMetres: 0 }, outlet],
    [source, { ...lake, retainedWaterLitres: 20_000 }, outlet],
    [{ ...source, downstreamNodeId: "ridge" }, lake, outlet],
    [{ ...source, chaosUnits: Number.MAX_SAFE_INTEGER }, lake, outlet],
  ];
  for (const nodes of badNodes) await assert.rejects(() => solve(fixture(nodes)));
  for (const invalid of [
    { schemaVersion: 99 }, { worldId: "other" }, { atlasRevision: "bad revision" }, { catchmentId: "" },
    { revision: Number.MAX_SAFE_INTEGER }, { worldDay: -1 }, { nodes: [] },
    { nodes: new Array(MAX_WORLD_CATCHMENT_NODES + 1).fill(source) },
  ]) await assert.rejects(() => solve({ ...fixture(), ...invalid }));
  for (const forcing of [
    [], [weather[0], weather[0]], [weather[0], { ...weather[1], nodeId: "ocean" }],
    [{ ...weather[0], precipitationLitres: -1 }, weather[1]],
    [{ ...weather[0], airTemperatureMilliC: NaN }, weather[1]],
    [{ ...weather[0], airTemperatureMilliC: -273151 }, weather[1]],
    [{ ...weather[0], meltLimitLitres: 1.4 }, weather[1]],
    [{ ...weather[0], precipitationLitres: Number.MAX_SAFE_INTEGER }, weather[1]],
    [{ ...weather[0], airTemperatureMilliC: 2_000, precipitationLitres: 20_000 }, weather[1]],
  ]) await assert.rejects(() => advance(fixture(), forcing));
});

test("three accelerated years replay identically with mass closure, seasonal melt and bounded state", async () => {
  const initial = { ...fixture([
    { ...source, dailyDischargeCapacityLitres: 1000, remainingDischargeLitres: 1000 },
    { ...lake, dailyDischargeCapacityLitres: 1000, remainingDischargeLitres: 1000 }, outlet,
  ]), worldDay: 0 };
  async function run() {
    let snapshot = structuredClone(initial);
    let hash = "";
    let maxSnow = 0;
    let warmSnow = 0;
    for (let day = 1; day <= 1080; day++) {
      const phase = Math.floor((day % 360) / 90);
      // This is an authored deterministic disposable weather series, not a climate-generator claim.
      const cold = phase === 3;
      const forcing = [
        { nodeId: "ridge", precipitationLitres: day % 7 + 4, airTemperatureMilliC: cold ? -2000 : 3000, meltLimitLitres: 30 },
        { nodeId: "lake", precipitationLitres: day % 5 + 1, airTemperatureMilliC: cold ? 3000 : -2000, meltLimitLitres: 30 },
      ];
      const result = await advance(snapshot, forcing);
      assert.equal(result.water.residualLitres, 0);
      assert.equal(result.chaos.residualUnits, 0);
      assert.equal(result.southernSeasonIndex, (result.northernSeasonIndex + 2) % 4);
      snapshot = result.snapshot;
      hash = result.outputHash;
      assert.equal(snapshot.worldDay, day);
      for (const n of snapshot.nodes) assert.ok(n.waterLitres <= n.storageLimitLitres && n.waterLitres >= 0);
      const snow = node(result, "ridge").snowWaterEquivalentLitres;
      maxSnow = Math.max(maxSnow, snow);
      if (day === 450) warmSnow = snow;
    }
    assert.ok(maxSnow > 100);
    assert.equal(warmSnow, 0);
    return { snapshot, hash, maxSnow };
  }
  assert.deepEqual(await run(), await run());
});

test("all specified pooling kinds retain their water and exact integer transport stays conservative near safe-number limits", async () => {
  const huge = Number.MAX_SAFE_INTEGER - 100;
  for (const kind of ["lake", "wetland", "cavern", "canal", "impoundment"]) {
    const original = fixture([
      { ...source, waterLitres: huge, chaosUnits: huge - 1, storageLimitLitres: huge },
      { ...lake, kind, waterLitres: 20, chaosUnits: 0 }, outlet,
    ]);
    const settled = await solve(original);
    assert.equal(settled.water.residualLitres, 0);
    assert.equal(settled.chaos.residualUnits, 0);
    assert.equal(node(settled, "ridge").chaosUnits, huge - 40);
    assert.equal(node(settled, "lake").waterLitres, 50);
    assert.equal(node(settled, "lake").chaosUnits, 33);
    assert.equal(settled.chaos.exportedUnits, 6);
  }
});
