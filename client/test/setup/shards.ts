import { relative } from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";

/**
 * How the cloud's `client` job shares the suite among its runners (`--shard`, .github/workflows/test.yml). Vitest's own
 * sharding cuts the files by a hash of their paths into equal counts, and most of this suite's time is in a few of them:
 * the files are dealt out by what they cost instead. A file's weight only moves it between shards and up or down the
 * order: every file given is run in exactly one shard, listed here or not, so a stale or missing weight costs balance and
 * never coverage.
 */

/**
 * Seconds of test time for each file that took 40 s or more on the cloud's runners (run 48978175932, 2026-12-12), by its path
 * under `client/`. Worth refreshing from a run's log when the shards' times drift apart.
 */
export const FILE_SECONDS: Readonly<Record<string, number>> = {
  "test/inside/townShops.test.ts": 40,
  "test/inside/groceryHours.test.ts": 30,
  "test/inside/groceryBuy.test.ts": 15,
  "test/inside/groceryFamily.test.ts": 40,
  "test/inside/groceryMarks.test.ts": 20,
  "test/inside/groceryArrangements.test.ts": 45,
  "test/townWorld/groceryMesh.test.ts": 40,
  "test/townWorld/insideBuild.test.ts": 45,
  "test/townWorld/insideBuildImports.test.ts": 1,
  "test/townWorld/roomVisits.test.ts": 15,
  "test/townWorld/roomNav.test.ts": 15,
  "test/townWorld/roomClips.test.ts": 2,
  "test/townWorld/roomQueue.test.ts": 2,
  "test/townWorld/roomStaff.test.ts": 1,
  "test/townWorld/roomActors.test.ts": 10,
  "test/townWorld/roomLife.test.ts": 100,
  "test/townWorld/roomLifeGlue.test.ts": 20,
  "test/townWorld/roomLamps.test.ts": 5,
  "test/townWorld/roomLifeDebug.test.ts": 3,
  "test/game/doorsTalk.test.ts": 3,
  "test/townWorld/talkPick.test.ts": 4,
  "test/i18n/talkTable.test.ts": 3,
  "test/townWorld/talkTarget.test.ts": 5,
  "test/townWorld/soak.test.ts": 2,
  "test/townWorld/remarks.test.ts": 3,
  "test/townWorld/remarkGlue.test.ts": 4,
  "test/townWorld/talkExchange.test.ts": 4,
  "test/townWorld/roomWarm.test.ts": 15,
  "test/townWorld/roomPeopleOthers.test.ts": 5,
  "test/roadside/pullOffGround.test.ts": 757,
  "test/townWorld/openFaces.test.ts": 563,
  "test/townWorld/geometry.test.ts": 533,
  "test/roadside/wayWalk.test.ts": 514,
  "test/townGround/clearing.test.ts": 180,
  "test/townGround/clearingTrunksA.test.ts": 120,
  "test/townGround/clearingTrunksB.test.ts": 120,
  "test/roadside/stationCar.test.ts": 327,
  "test/townWorld/cornerSpread.test.ts": 318,
  "test/roadside/stationGround.test.ts": 309,
  "test/roadside/stationSign.test.ts": 307,
  "test/coldOpen/coldScareSound.test.ts": 228,
  "test/roadside/stationWords.test.ts": 197,
  "test/roadside/wayGaps.test.ts": 195,
  "test/roadside/padCar.test.ts": 194,
  "test/roadside/stops.test.ts": 194,
  "test/roadside/furnitureClear.test.ts": 192,
  "test/roadside/lotPaving.test.ts": 187,
  "test/roadside/farWalk.test.ts": 183,
  "test/car/body.test.ts": 173,
  "test/forest/mineInsideGeometry.test.ts": 159,
  "test/townWorld/steps.test.ts": 153,
  "test/town/coverReject.test.ts": 129,
  "test/townWorld/terrainUnderStreets.test.ts": 116,
  "test/townWorld/depthSeparation.test.ts": 112,
  "test/town/business.test.ts": 105,
  "test/town/estuaryDry.test.ts": 102,
  "test/forest/towerGeometry.test.ts": 101,
  "test/forest/pathRouteWorlds.test.ts": 98,
  "test/furniture/roadside.test.ts": 98,
  "test/townWorld/buildingFronts.test.ts": 97,
  "test/townGround/fill.test.ts": 94,
  "test/car/trestleSurface.test.ts": 94,
  "test/coldOpen/homeFlat.test.ts": 90,
  "test/town/downtown.test.ts": 89,
  "test/town/size.test.ts": 87,
  "test/forest/pathClutter.test.ts": 79,
  "test/townWorld/streetGround.test.ts": 78,
  "test/townWorld/decks.test.ts": 77,
  "test/townRail/noRailArray.test.ts": 76,
  "test/townWorld/flanks.test.ts": 72,
  "test/town/determinism.test.ts": 68,
  "test/car/driveRunSeeds.test.ts": 67,
  "test/map/grocery.test.ts": 20,
  "test/needs/grocerySound.test.ts": 10,
  "test/game/roomDebug.test.ts": 8,
  "test/map/estuary.test.ts": 67,
  "test/coldOpen/coldQueue.test.ts": 66,
  "test/town/estuaryPort.test.ts": 64,
  "test/townWorld/townBridgeGeometry.test.ts": 64,
  "test/townWorld/signAtlas.test.ts": 63,
  "test/town/junctions.test.ts": 63,
  "test/town/estuaryLayout.test.ts": 62,
  "test/coldOpen/steppedGround.test.ts": 62,
  "test/coldOpen/coldGame.test.ts": 61,
  "test/townWorld/bridgeDeck.test.ts": 61,
  "test/townWorld/jetties.test.ts": 61,
  "test/roadside/farKeep.test.ts": 61,
  "test/driveIn/driveInSide.test.ts": 60,
  "test/townRail/estuaryTrestle.test.ts": 60,
  "test/town/coastGuard.test.ts": 59,
  "test/villages/highway.test.ts": 58,
  "test/townWorld/nightPeople.test.ts": 58,
  "test/town/props.test.ts": 58,
  "test/town/inlandRoadGround.test.ts": 57,
  "test/townRail/crossings.test.ts": 57,
  "test/townWorld/keptTown.test.ts": 56,
  "test/townWorld/bridgeArches.test.ts": 56,
  "test/town/fenceGates.test.ts": 54,
  "test/townWorld/meshes.test.ts": 53,
  "test/roadside/terraceRamp.test.ts": 53,
  "test/roadside/padFlatGround.test.ts": 53,
  "test/town/roads.test.ts": 52,
  "test/townGround/estuaryGround.test.ts": 51,
  "test/forest/towerSteps.test.ts": 51,
  "test/roadside/farVillages.test.ts": 47,
  "test/forest/pathMask.test.ts": 47,
  "test/townWorld/solid.test.ts": 47,
  "test/townWorld/bridgeGeometry.test.ts": 47,
  "test/forest/mineMaze.test.ts": 46,
  "test/inside/villageLift.test.ts": 46,
  "test/town/harbour.test.ts": 46,
  "test/villages/highwayNames.test.ts": 46,
  "test/town/trackClear.test.ts": 46,
  "test/townWorld/highwayPaving.test.ts": 45,
  "test/townGround/groundDigest.test.ts": 45,
  "test/forest/gladeMaskNoAlloc.test.ts": 44,
  "test/coldOpen/homeSight.test.ts": 43,
  "test/townWorld/walkers.test.ts": 43,
  "test/townWorld/roadsideDrawing.test.ts": 42,
  "test/town/validity.test.ts": 41,
  "test/driveIn/driveShots.test.ts": 41,
  "test/townRail/spur.test.ts": 40,
  "test/forest/towerSite.test.ts": 40,
};

/** What a file not listed is taken to cost: the average of the rest in the same run, its imports included. */
export const OTHER_SECONDS = 7;

export function weightOf(path: string): number {
  return FILE_SECONDS[path] ?? OTHER_SECONDS;
}

/** The paths, heaviest first, equal weights by path: the same order on every machine, whatever order they come in. */
export function heaviestFirst(paths: readonly string[]): string[] {
  return [...paths].sort((a, b) => weightOf(b) - weightOf(a) || (a < b ? -1 : a > b ? 1 : 0));
}

/** The paths dealt into `count` shards: each, heaviest first, to the shard with the least so far. */
export function dealShards(paths: readonly string[], count: number): string[][] {
  const shards: string[][] = Array.from({ length: count }, () => []);
  const totals: number[] = shards.map(() => 0);
  for (const path of heaviestFirst(paths)) {
    const lightest = totals.indexOf(Math.min(...totals));
    shards[lightest]!.push(path);
    totals[lightest]! += weightOf(path);
  }
  return shards;
}

/** Vitest's sequencer, but for a sharded run: shards dealt by weight, and each started on its heaviest files. */
export class ShardSequencer extends BaseSequencer {
  private pathOf(spec: TestSpecification): string {
    return relative(this.ctx.config.root, spec.moduleId).replaceAll("\\", "/");
  }

  private byPath(specs: TestSpecification[], paths: readonly string[]): TestSpecification[] {
    const found = new Map(specs.map((spec) => [this.pathOf(spec), spec]));
    return paths.map((path) => found.get(path)!);
  }

  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard!;
    // Only skip explicitly verified paths. Anything Vitest discovers beyond
    // the planner's inventory still runs. Local and full runs omit nothing.
    const reused = new Set<string>(JSON.parse(process.env.PORT_REUSED_TESTS || "[]"));
    const paths = files.map((f) => this.pathOf(f)).filter((path) => !reused.has(path));
    return this.byPath(files, dealShards(paths, count)[index - 1]!);
  }

  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    if (!this.ctx.config.shard) return super.sort(files);
    return this.byPath(files, heaviestFirst(files.map((f) => this.pathOf(f))));
  }
}
