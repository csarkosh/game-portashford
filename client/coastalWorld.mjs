// Port Ashford's extensions to the pinned engine. Apply before Vite lowers
// TypeScript or inlines WGSL, in both the client and its worker builds.
// Stop the build if an engine update changes an expected insertion point.
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { readFileSync } from "node:fs";

const src = resolve(dirname(fileURLToPath(import.meta.url)), "src");
function change(source, needle, replacement) {
  if (!source.includes(needle)) throw Error("Coast integration point missing: " + needle);
  return source.replace(needle, replacement);
}

// Load the adapted sources before transpilation. This also keeps the
// generated line numbers and the source text in hidden maps in sync.
function engineModule(id) {
  let code;
  if (id.endsWith("/engine/src/game/lite/seaPlugin.ts")) {
    code ??= readFileSync(id,"utf8");
    return 'import shore from "/src/highwayVerge/shore.wgsl?raw";\nimport blend from "/src/highwayVerge/shoreBlend.wgsl?raw";\n'+
      change(code,"...(behind !== null ? { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: WATER_THROUGH_FINAL_WGSL } : {}),",
        "CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: behind !== null ? WATER_THROUGH_FINAL_WGSL + frameReads(shore) : blend,");
  }
  if (id.endsWith("/engine/src/game/impostorField.ts")) {
    code ??= readFileSync(id,"utf8");
    return change(code,"IMPOSTOR_CROWN_CLOSE = 8;", "IMPOSTOR_CROWN_CLOSE = 2;");
  }
  if (id.endsWith("/engine/src/game/forestField.ts")) {
    code ??= readFileSync(id,"utf8");
    // Give a moving camera a longer overlap without moving the draw limits.
    code = change(code,"[30, LOD_RING_0]", "[23, LOD_RING_0]");
    code = change(code,"[61, LOD_RING_1]", "[51, LOD_RING_1]");
    return change(code,"[nearRadius - 20, nearRadius]", "[nearRadius - (nearRadius <= LOD_RING_1 ? 26 : 48), nearRadius]");
  }
  if (id.endsWith("/engine/src/game/lite/groundTextures.ts")) {
    return change(readFileSync(id,"utf8"), "bytes: map.byteLength,", "pixels: map, bytes: map.byteLength,");
  }
  if (id.endsWith("/engine/src/game/lite/renderer.ts")) {
    code ??= readFileSync(id,"utf8");
    code = change(code,"standing.blades?.cull(cullPose);","standing.forest?.look(cullPose); standing.blades?.cull(cullPose);");
    code = change(code, "frameFit.frame(frame.dt);", "frameFit.frame(frame.dt); postView.grove = (postView.grove ?? 0) + (Math.min(1, (canopyRead?.value ?? 0)*1.6)*(1-(light.sky?.night ?? 0)) - (postView.grove ?? 0)) * (1-Math.exp(-3*frame.dt));");
    code = 'import { immersion } from "/src/game/weather/immersion.ts";\n'+code;
    code = change(code, "const stared = side.stare(", `
        postView.immersion = postView.coast?.bank > 0.001 && standing.cloudGround
          ? immersion(standing.cloudGround.pixels, CLOUD_GROUND_SIZE, cloudSteps > 0 ? cloud.ground : null,
              CLOUD_GROUND_SPAN, pose, coverAt, postView.driftX, postView.driftZ, postView.immersion, dt)
          : undefined;
        const stared = side.stare(`);
    // The integral of the rotating wind direction moves the deck smoothly
    // (3.2 m/s). The offsets stay bounded even across a long-running world.
    code = change(code, "setFoliageWind(wind, windPlayers);", `
      setFoliageWind(wind, windPlayers);
      postView.coast = weather.dread === 0 && weather.bank !== undefined ? weather : null;
      postView.sunHeight = light.sky?.sunDir.y ?? -1;
      postView.driftX = 611.15 * wind.dirZ;
      postView.driftZ = -611.15 * wind.dirX;`);
    // Keep the same height samples in overlapping parts of the ground map
    // as it recentres. Leave the directed cloud pass on its original grid.
    code = change(code, "const build = cloudGroundPlanStep(cloudGroundPlan, pose.x, pose.z, over, trailDistanceNow, cloudMarchSteps(next) > 0);", `
          const coastalBank = postView.coast?.bank > 0.001;
          const cell = CLOUD_GROUND_SPAN / CLOUD_GROUND_SIZE;
          const groundX = coastalBank ? Math.round(pose.x / cell) * cell : pose.x;
          const groundZ = coastalBank ? Math.round(pose.z / cell) * cell : pose.z;
          const build = cloudGroundPlanStep(cloudGroundPlan, groundX, groundZ, over, trailDistanceNow, cloudMarchSteps(next) > 0 || coastalBank);`);
    // Low only needs the surface close to the player. At the map's
    // 8 m refresh boundary it still contains the full 10.8 m fade.
    code = change(code, "const mapSize = splashCoverMap(",
      "const nearRain = options.coastalRain && tier === 'low'; const mapSize = nearRain ? { texels: 192, extent: 40, step: 8, ahead: 0 } : splashCoverMap(");
    code = change(code, "createLiteRainMap(engine, scene, tier, mapSize)",
      "createLiteRainMap(engine, scene, nearRain ? 'medium' : tier, mapSize)");
    // coverAt follows the player while the camera hangs back behind the car.
    code = change(code, "standing.splash?.update(weather, splashFrame);",
      "splashFrame.focus = coverAt; standing.splash?.update(weather, splashFrame);");
    // Simulation positions are capsule centres. Contact starts at the sole.
    return change(code, "windPlayers[bending * 3 + 1] = player.pos.y;",
      "windPlayers[bending * 3 + 1] = player.pos.y - PLAYER_HALF.y;");
  }
  if (id.endsWith("/engine/src/game/lite/rainSplash.ts")) {
    code ??= readFileSync(id,"utf8");
    // The low tier has no splash instances by default. Use a bounded
    // subset of the medium list on its compact map (240 at full rain).
    code = change(code, "const gain = splashLookGain(reach, far);",
      "const gain = tier === 'low' ? 0.4 : splashLookGain(reach, far); const splashTier = tier === 'low' ? 'medium' : tier;");
    code = change(code, "splashInstances(tier, gain)", "splashInstances(splashTier, gain)");
    code = change(code, "splashesDrawn(w, tier, true, gain)", "splashesDrawn(w, splashTier, true, gain)");
    code = change(code, "const values = emptySplashStageUniforms();",
      "const values = { ...emptySplashStageUniforms(), splashFocus: [0,0,0] };");
    return change(code, "splashUniforms(frame.eye, w,", `
      values.splashFocus[0] = frame.focus.x;
      values.splashFocus[1] = frame.focus.z;
      values.splashFocus[2] = w.dread === 0 && w.bank !== undefined ? 1 : 0;
      splashUniforms(frame.eye, w,`);
  }
  if (id.endsWith("/engine/src/game/lite/lineOnly.ts")) {
    // Low draws ink directly to the canvas without the volumetric pass.
    code = change(readFileSync(id,"utf8"), "const layout = passLayout(record);",
      "record.coastBank = [0]; record.coastLens = [0,0,0]; record.coastHorizon = [0,0,0,0]; const layout = passLayout(record);");
    return change(code, "setLineWater(view, level, on, seconds) {",
      `setLineWater(view, level, on, seconds) {
      record.coastBank[0] = view.coast?.bank ?? 0;
      record.coastLens[0] = view.immersion ?? 0;
      record.coastLens[1] = (view.driftX ?? 0) * 0.14;
      record.coastLens[2] = (view.driftZ ?? 0) * 0.14;
      const horizon = record.coastHorizon;
      const scale = Math.tan(view.fov / 2);
      horizon[0] = view.forward.y;
      horizon[1] = view.right.y * scale * view.aspect;
      horizon[2] = view.up.y * scale;
      horizon[3] = view.sunHeight ?? -1;`);
  }
  if (id.endsWith("/engine/src/game/lite/postChain.ts")) {
    code ??= readFileSync(id,"utf8");
    code = change(code,"...emptyFarSoftUniforms(),", "...emptyFarSoftUniforms(), grove: [0], coast: [0,0,0,0], coastDrift: [0,0], coastEye: [0],");
    // One scalar fits between shadeMonster and halfTexel in the existing
    // 512-byte grade layout. Its clock already advances independently of input.
    code = change(code,"...emptyGradeUniforms(),", "...emptyGradeUniforms(), coastLens: [0],");
    code = change(code,'write("grade", records.grade);',`
      const wetLens = Math.min(1, Math.max(0, ((view.immersion ?? 0) - 0.004) / 0.038));
      records.grade.coastLens[0] = (view.coast?.bank ?? 0) * wetLens * wetLens * (3 - 2 * wetLens);
      write("grade", records.grade);`);
    return change(code,'write("farSoft", records.farSoft);',`
      const f = records.farSoft, w = view.coast;
      f.coast[0] = w?.bank ?? 0;
      f.coast[1] = w?.opening ?? 0;
      f.coast[2] = w?.rain ?? 0;
      f.coast[3] = w ? view.sunHeight : 0;
      f.coastEye[0] = view.immersion ?? 0;
      f.coastDrift[0] = view.driftX ?? 0;
      f.coastDrift[1] = view.driftZ ?? 0;
      f.grove[0] = (view.grove ?? 0) * (1 - 0.64*f.coast[2] - 0.33*f.coast[0]);
      write("farSoft", records.farSoft);`);
  }
  if (id.endsWith("/engine/src/game/frameSize.ts")) {
    code ??= readFileSync(id,"utf8");
    return change(code, "scaled ? createRenderScale()", 'scaled ? createRenderScale(tier === "medium" ? [1, 0.84, 0.75, 0.69] : undefined, tier === "medium")');
  }
  if (id.endsWith("/engine/src/game/renderScale.ts")) {
    code ??= readFileSync(id,"utf8");
    // Medium reacts to sustained missed refreshes before it reaches 48 Hz.
    // Reserve the smallest step for sustained load. Recover more slowly than we drop.
    code = change(code, "RENDER_SCALE_STEPS): RenderScale {", "RENDER_SCALE_STEPS, medium = false): RenderScale {");
    code = change(code, "hz < RENDER_SCALE_SLOW_HZ", "hz < (medium ? 58 : RENDER_SCALE_SLOW_HZ)");
    code = change(code, "hz > RENDER_SCALE_FAST_HZ", "hz > (medium ? 59.5 : RENDER_SCALE_FAST_HZ)");
    code = change(code, "fastRun >= RENDER_SCALE_RISE_WINDOWS", "fastRun >= (medium ? 18 : RENDER_SCALE_RISE_WINDOWS)");
    return change(code,"elapsed < RENDER_SCALE_WINDOW_S", "elapsed < (medium ? 0.6 : RENDER_SCALE_WINDOW_S)");
  }
  const contact = 'import { brush } from "/src/highwayVerge/contact.ts";\n';
  if (id.endsWith("/engine/src/game/foliageUniforms.ts"))
    return contact + change(readFileSync(id,"utf8"),"wind = record;", "brush.update(record.time, positions); wind = record;");
  if (id.endsWith("/engine/src/game/lite/frameBlock.ts"))
    return contact + change(readFileSync(id,"utf8"),"data[players + i * 4] =", "data[players + i * 4 + 3] = brush.packed[i]; data[players + i * 4] =");
  if (id.endsWith("/engine/src/game/lite/forestPlugins.ts")) {
    code ??= readFileSync(id,"utf8");
    code = change(code,"players[i * 4] =", "players[i * 4 + 3] = brush.packed[i]; players[i * 4] =");
    code = change(code,"fill(wgsl(foliageColourSource)", "isGrassProfile(v.foliage.profile) ? wgsl(grassRoot) : fill(wgsl(foliageColourSource)");
    code = change(code, 'contact: v.deadwood === null ? "" :', 'contact: v.deadwood === null ? wgsl(rootCollar) :');
    return contact + 'import rootCollar from "/src/highwayVerge/rootCollar.wgsl?raw";\nimport grassRoot from "/src/highwayVerge/grassRoot.wgsl?raw";\nconst isGrassProfile = p => p === FOLIAGE_PROFILES.GRASS || p === FOLIAGE_PROFILES.MEADOW || p === FOLIAGE_PROFILES.BLADES;\nimport { FOLIAGE_PROFILES } from "../foliageUniforms.js";\n' +
      change(code,"fill(wgsl(foliageSource), { clumpCell:", "fill(wgsl(foliageSource), { grassPigment: String(isGrassProfile(v.foliage.profile)), treeMotion: String(v.foliage.profile === FOLIAGE_PROFILES.TREE), bladeContact: String(blades), clumpCell:");
  }
  if (id.endsWith("/engine/src/game/lite/forestMeshes.ts")) {
    code ??= readFileSync(id,"utf8");
    code='import { groveGeometry, groveNames, groveLists, varyColony } from "/src/highwayVerge/groves.ts";\n'+code;
    code=change(code,"function* rebuild(x: number, z: number)", `
      const landmarks = groveNames.map(name => {
        const still={foliage:null,fade:true,conform:false,deadwood:null};
        const g=groveGeometry(name);
        const mesh=createMeshFromData(engine,"grove_"+name,g.positions,g.normals,g.indices,undefined,undefined,undefined,g.colors);
        mesh.material=material({metallicFactor:0,roughnessFactor:1,doubleSided:true,baseColorFactor:[1,1,1,1]},0,
          [oneSidedLightPlugin(),vegetationPlugin({eye:options.eye,frame:options.frame,shared:options.shared,match:false,light:false,moss:null,sky:true,...still})],options.wet.bark);
        mesh.renderOrder=orders.of(mesh.material);
        return bucket([mesh],[vegetationInstanceLayout(still)],[-2,-1,38,55]);
      });
      function* rebuild(x: number, z: number)`);
    code=change(code,"const filled = new Set<number>();", `
      const filled = new Set<number>();
      groveLists(seed,bands.near,origin.x,origin.z).forEach((list,k)=>{
        const target=landmarks[k], matrices=treeMatrixBuffer(list,false);
        varyColony(list,matrices);
        const fadeBands=fadeBandsBuffer(list.length,target.fade);
        handOver({show:()=>view.replace(target,matrices,{fadeBands}),bytes:handOverBytes(target,list.length)});
      });`);
    code = change(code,"FOLIAGE_PROFILES.TREE, part.max.y", "FOLIAGE_PROFILES.TREE, box.max.y");
    code = change(code,"type FarLists = {","const view = forestView(apply); type FarLists = {");
    code = change(code,"update(x, z) {","look: view.look, update(x, z) {");
    code = change(code,"show: () => apply(target, matrices, { fadeBands })","show: () => view.replace(target, matrices, { fadeBands })");
    code = change(code,"const card = cardGeometry(board.quad);","const card = forestCard(board.quad,albedo,IMPOSTOR_BAKE_SIZE) ?? cardGeometry(board.quad);");
    // Beyond the ink transition the baked colour carries the silhouette.
    // Skip the normal map fetch and tangent basis on these cards alone.
    code = change(code, "const normals = createTexture2DFromPixels(engine, cardNormals(normal)", 'const normals = options.tier === "medium" ? null : createTexture2DFromPixels(engine, cardNormals(normal)');
    code = change(code, "normals.sampler = sampler;", "if (normals) normals.sampler = sampler;");
    code = change(code, "baked.push(colour, normals);", "baked.push(colour); if (normals) baked.push(normals);");
    code = change(code, "albedo.byteLength + normal.byteLength, 2", "albedo.byteLength + (normals ? normal.byteLength : 0), normals ? 2 : 1");
    code = change(code, "normalTexture: normals, metallicFactor", '...(options.tier === "medium" ? {} : { normalTexture: normals }), metallicFactor');
    code = change(code, "maxAnisotropy: CARD_ANISOTROPY", 'maxAnisotropy: options.tier === "medium" ? 1 : CARD_ANISOTROPY');
    code = change(code,"const lists: FarLists = {",
      "const lists: FarLists = { roadside: roadsideTrees(bands,seed,origin.x,origin.z,options.tier === 'low',options.tier === 'medium'),");
    // Eliminate cards beyond their fully transparent distance before
    // computing per-tree yaw or staging instance uploads.
    code = change(code, "const lattice = lists.lattice[slot] ?? [];", `const within = (items,d) => options.tier==="medium" ? items.filter(t=>(t.x-lists.x)**2+(t.z-lists.z)**2 < d*d) : items;
      const lattice=within(lists.lattice[slot] ?? [],690);`);
    code = change(code, "const fill = lists.fill[slot] ?? [];", "const fill=within(lists.fill[slot] ?? [],575);");
    code = change(code,"const matrices = yield* impostorMatrixSlices(",
      "lists.roadside.cards(lattice,fill,fadeBands); const matrices = yield* impostorMatrixSlices(");
    code = change(code,"handOver(listOf(target, treeMatrixBuffer(list, false), { groundGrad: groundGradBuffer(list) }));",
      "const matrices = treeMatrixBuffer(list,false); const groundGrad = groundGradBuffer(list); const fadeBands = lists.roadside.mesh(list,fadeBandsBuffer(list.length,target.fade)); handOver({show: () => view.replace(target,matrices,{groundGrad,fadeBands}),bytes: handOverBytes(target,list.length)});");
    // Keep the baked branch layout through the outer 3D ring. The
    // trunk keeps its lower detail level and its original instance.
    code = change(code,"parts.forEach((part, p) => {\n          const isCrown = part.facts.alphaMask;",
      "parts.forEach((part, p) => {\n          const isCrown = part.facts.alphaMask; if (lod === 2 && isCrown) part = source.find(s => s.facts.alphaMask) ?? part;");
    // Bark needs the same fade attribute and shader as the attached crown.
    code = change(code,"foliage: sway(bark), fade: false", "foliage: sway(bark), fade: true");
    code = change(code,"foliage: null, fade: false, conform: true, deadwood: null", "foliage: null, fade: true, conform: true, deadwood: null");
    code = change(code,"fade: isCrown, conform: true", "fade: true, conform: true");
    code = change(code,"name, part.positions.slice(), part.normals.slice()", 'name, /^forest_(giant|sapling)_/.test(name) ? coastalBoughs(part.positions,name) : part.positions.slice(), part.normals.slice()');
    code = change(code,"setPbrAlphaCutoff(made, part.facts.alphaCutoff);",
      'made.plugins.push(coastalCrown(part.facts.material ?? "")); setPbrAlphaCutoff(made, 0.16);');
    return 'import { forestCard } from "/src/highwayVerge/forestCard.ts";\nimport { forestView } from "/src/highwayVerge/forestView.ts";\nimport { roadsideTrees } from "/src/highwayVerge/roadTrees.ts";\nimport { coastalBoughs, coastalCrown } from "/src/highwayVerge/canopy.ts";\n'+code;
  }
  if (id.endsWith("/engine/src/game/clipmap.ts")) {
    code ??= readFileSync(id,"utf8");
    const cover = "a.cover[at] = Math.min(1, gcGrass);";
    return 'import { rootField } from "/src/highwayVerge/rootShade.ts";\nconst trunkShade = rootField();\n'+
      change(code, cover, cover+`
        if (t.spacing<=2 && canopy>0.01) {
          const contact = trunkShade(seed,x,z,t.spacing);
          a.colors[c] *= 1-0.37*contact;
          a.colors[c+1] *= 1-0.40*contact;
          a.colors[c+2] *= 1-0.33*contact;
        }`);
  }
  if (id.endsWith("/engine/src/game/lite/cliffMeshes.ts")) {
    code ??= readFileSync(id,"utf8");
    return change(code,"fade: far, conform: false", "fade: true, conform: false");
  }
  if (id.endsWith("/engine/src/game/cliffInstances.ts")) {
    code ??= readFileSync(id,"utf8");
    code = change(code,"const rings = CLIFF_RINGS[quality];","const rings = CLIFF_RINGS[quality]; const transitions = cliffTransitions(rings);");
    code = change(code,"bands: lod === CLIFF_FAR_LOD","bands: true");
    code = change(code,"cliffBands(all, ox, oz, rings)", "cliffLists(all, ox, oz, transitions, CLIFF_PAD+6)");
    code = change(code,"if (lod === CLIFF_FAR_LOD) list.bands.set(farBands,", "list.bands.set(transitions[lod],");
    return 'import { cliffLists, cliffTransitions } from "/src/highwayVerge/scenery.ts";\nimport { CLIFF_PAD } from "./cliffField.js";\n'+code;
  }
  if (id.endsWith("/engine/src/game/beachField.ts")) {
    code ??= readFileSync(id,"utf8");
    code = change(code, "[70, 60, 100, 90]", "[100, 88, 178, 148]");
    code = change(code,"BEACH_FADE_FRACTION = 0.25", "BEACH_FADE_FRACTION = 0.46");
    return change(code,"const end = (BEACH_RADII[kind] as number) * reach;", "const end = (BEACH_RADII[kind] as number) * reach - BEACH_FADE_MIN_RAMP;");
  }
  if (id.endsWith("/engine/src/game/lite/clutterMeshes.ts")) {
    code ??= readFileSync(id,"utf8");
    code = `import stump from "/src/highwayVerge/stump.wgsl?raw";
      import field from "/src/highwayVerge/field.wgsl?raw";
      import stumpVertex from "/src/highwayVerge/stumpVertex.wgsl?raw";
      import {stumpGeometry} from "/src/highwayVerge/stump.ts";
      `+change(code, "if (first.facts.alphaMask) setPbrAlphaCutoff", `if (id==="clutter.fungus_b") {
        made.plugins.push({
          name:"CutCedar", priority:215,
          getVaryings:()=>[{name:"vStump",type:"vec3<f32>"}],
          getCustomCode:stage=>stage==="vertex"?{CUSTOM_VERTEX_MAIN_END:stumpVertex}:
            {CUSTOM_FRAGMENT_DEFINITIONS:field,CUSTOM_FRAGMENT_BEFORE_LIGHTS:stump},
        });
        const stumpMesh=stumpGeometry();
        rows.push({material:made,vegetation,levels:[[stumpMesh],[stumpMesh]]});
        continue;
      }
      if (first.facts.alphaMask) setPbrAlphaCutoff`);
    // Fade solid geometry too. Each existing list carries the two bands.
    code = change(code,"dressed?.matched ?? false, first.facts.alphaMask","dressed?.matched ?? false, true");
    // Share the low-poly ground pieces between near and far on Medium
    // where long grass and the ink layer already break up their outlines.
    code = change(code, "const [nearName, farName] = clutterLodNames(cls);", "const [nearName, farName] = groundLods(cls,options.tier);");
    code = change(code, "model(id, clutterLodNames(cls))", "model(id, groundLods(cls,options.tier))");
    // Procedural grass retains the old per-instance fade, trample frame,
    // wind and terrain tint. No alpha atlas, no extra material or draw.
    code = change(code,"pending.push(ids.length === 0", "pending.push(cls === CLUTTER_GRASS || cls === CLUTTER_MEADOW || ids.length === 0");
    code = change(code,"if (cls === CLUTTER_SHRUB) rows.push", 'if (cls === CLUTTER_GRASS) rows.push(builtRows(cls,"tuft",2,tussock)); else if (cls === CLUTTER_MEADOW) rows.push(builtRows(cls,"sedge",1,(_,lod)=>tussock(2,lod))); else if (cls === CLUTTER_SHRUB) rows.push');
    code = change(code,"const vegetation = vegetationOf(cls, look, matched, false);","const vegetation = vegetationOf(cls, look, matched, true);");
    code = change(code,"roughnessFactor: SHRUB_ROUGHNESS, doubleSided: true }, SHRUB_F0", "roughnessFactor: matched ? 1 : SHRUB_ROUGHNESS, doubleSided: true }, matched ? 0 : SHRUB_F0");
    return 'import { tussock } from "/src/highwayVerge/tussock.ts";\nimport { CLUTTER_GRASS, CLUTTER_MEADOW, CLUTTER_BOULDER, CLUTTER_ROCK, CLUTTER_FLOWER } from "../../sim/clutter.js";\nfunction groundLods(cls,tier){ return tier === "medium" && (cls === CLUTTER_BOULDER || cls === CLUTTER_ROCK || cls === CLUTTER_FLOWER) ? ["LOD1","LOD2"] : clutterLodNames(cls); }\n'+code;
  }
  if (id.endsWith("/engine/src/game/clutterInstances.ts")) {
    code ??= readFileSync(id,"utf8");
    code = change(code,"const TILTED = new Set<number>([CLUTTER_ROCK,", "const TILTED = new Set<number>([CLUTTER_GRASS,CLUTTER_MEADOW,CLUTTER_ROCK,");
    return change(code,"new Set([CLUTTER_GRASS]);",
      "new Set([CLUTTER_GRASS, CLUTTER_BUSH, CLUTTER_ROCK, CLUTTER_MEADOW, CLUTTER_FLOWER, CLUTTER_LITTER, CLUTTER_FERN, CLUTTER_SHRUB, CLUTTER_HIGHPLANT, CLUTTER_WETPLANT]);");
  }
  if (id.endsWith("/engine/src/game/clutterLists.ts")) {
    code ??= readFileSync(id,"utf8");
    const write = "writeFadeBands(bucket.list.staged.bands, i * 4, coverBands(bucket.fade, bucket.ramp, bucket.far, inst.hash));";
    return 'import {understoryEnd} from "/src/highwayVerge/scenery.ts";\n'+
      change(code,write,`const end = bucket.lod === FAR_LOD ? understoryEnd(bucket.cls,radiusScale,inst.hash) : Infinity;
      if (Number.isFinite(end)) {
        writeFadeBands(bucket.list.staged.bands, i * 4, [bucket.fade[0],bucket.fade[1],bucket.fade[1]+1,end]);
      } else { ${write} }`);
  }
  if (id.endsWith("/engine/src/game/clutterField.ts")) {
    code ??= readFileSync(id,"utf8");
    code = 'import {collectRadius, detailRadius, sceneryEdges, seamPadding, understoryEnd} from "/src/highwayVerge/scenery.ts";\n'+code;
    code = change(code,"[110, 110, 400, 110, 70, 110, 100, 50, 40, 70, 75, 160, 60, 60]", "collectRadius");
    code = change(code,"return Math.min(CLUTTER_RADII[cls] as number,", "return Math.min(detailRadius[cls] as number,");
    code = change(code,"const end = (CLUTTER_RADII[cls] as number) * radiusScale;", "return sceneryEdges(cls,radiusScale,clutterCell(cls));");
    code = change(code,"  const fractional = end * (1 - (CLUTTER_FADE_FRACTION[cls] as number));\n  const start = Math.max(0, Math.min(fractional, end - CLUTTER_FADE_MIN_RAMP));\n  return { start, end };", "");
    code = change(code,"if (d2 >= r2) continue;", `if (d2 >= r2) continue;
      const last = understoryEnd(cls,radiusScale,inst.hash) + seamPadding(cell);
      if (d2 >= last*last) continue;`);
    code = change(code,"seam.start - CLUTTER_FADE_MIN_RAMP","seam.start - seamPadding(cell)");
    code = change(code,"seam.end + CLUTTER_FADE_MIN_RAMP","seam.end + seamPadding(cell)");
    code = change(code,"end * 0.85, end - CLUTTER_FADE_MIN_RAMP", "end * 0.72, end - CLUTTER_FADE_MIN_RAMP");
    code = change(code,"Math.min(COVER_RAMP_WIDTH, end - start)", "Math.min(Math.max(COVER_RAMP_WIDTH, 0.78 * (end - start)), end - start)");
    code = change(code,'return tier === "low" ? CLUTTER_REACH_LOW : CLUTTER_REACH;', 'return tier === "low" ? CLUTTER_REACH_LOW : tier === "medium" ? 0.55 : CLUTTER_REACH;');
  }
  if (id.endsWith("/engine/src/game/clutterField.ts") || id.endsWith("/engine/src/game/clutterServe.ts")) {
    code ??= readFileSync(id,"utf8");
    return code.replaceAll(/clutterInCell\((head.seed|seed), cls, ([^,]+), ([^)]+)\)/g,"clutterInCell($1, cls, $2, $3, true)");
  }
  if (id.endsWith("/engine/src/sim/clutter.ts")) {
    code ??= readFileSync(id,"utf8");
    // Optional visual sampling only. Normal world queries and every
    // non-grass class retain their exact authored gates and seed stream.
    code = change(code,"cls: number, x: number, z: number, sample?: TerrainSample): number {","cls: number, x: number, z: number, sample?: TerrainSample, verge = false): number {");
    code = change(code,"cellZ: number): ClutterInstance | null {","cellZ: number, visual = false): ClutterInstance | null {");
    code = change(code,"const p = Math.min(1, clutterDensity(seed, cls, centreX, centreZ)", "const verge = visual && (cls === CLUTTER_GRASS || cls === CLUTTER_MEADOW); const p = Math.min(1, clutterDensity(seed, cls, centreX, centreZ, undefined, verge)");
    code = code.replaceAll("groundCoverAt(seed, x, z, s, r, rt, slopeSq, fm).grass",
      "groundCoverAt(seed, x, z, s, verge ? bladeDistance(seed,x,z,r) : r, rt, slopeSq, fm).grass * (verge ? vergeDensity(r,x,z,seed) : 1)");
    code = change(code,"const scale = cfg.scaleMin +", "const road = verge ? activeTerrainVariant().roadDistance?.(seed,x,z) ?? Infinity : Infinity; if (road < 5.65) return null; const scale = (1+0.23*(vergeDensity(road, x, z, seed)-1)) * (cfg.scaleMin +");
    code = change(code,"(cfg.scaleMax - cfg.scaleMin);","(cfg.scaleMax - cfg.scaleMin));");
    const optional = change(code, "function groundCoverInto(seed: number, x: number, z: number, sample: TerrainSample)", "function groundCoverInto(seed: number, x: number, z: number, sample: TerrainSample, bladeR?: number, bladeMask?: (mask: FeatureMask, seed: number, x: number, z: number) => FeatureMask)");
    return 'import { bladeDistance, vergeDensity } from "/src/highwayVerge/cover.ts";\n' +
      change(optional, "groundCoverCore(seed, x, z, sample, r, rt, sample.dx * sample.dx + sample.dz * sample.dz, fm);",
        "groundCoverCore(seed, x, z, sample, bladeR ?? r, rt, sample.dx * sample.dx + sample.dz * sample.dz, bladeMask?.(fm, seed, x, z) ?? fm);");
  }
  // Pass the paved-lot mask in from rendering. A direct import in the
  // shared sampler would close a cycle through the town and rail planner.
  if (id.endsWith("/engine/src/game/bladeField.ts")) {
    code ??= readFileSync(id,"utf8");
    return 'import { bladeDistance } from "/src/highwayVerge/cover.ts";\nimport { lotGrass } from "/src/highwayVerge/lotGrass.ts";\n' +
      change(code, "groundCoverInto(seed, x, z, s);", "groundCoverInto(seed, x, z, s, bladeDistance(seed, x, z, variant.roadDistance?.(seed, x, z) ?? Infinity), lotGrass);");
  }
  // Face patches can project up to four metres beyond the collision
  // surface. Keep the near-road cut inside the walker's 40 cm radius.
  if (id.endsWith("/engine/src/game/facePatches.ts")) {
    code ??= readFileSync(id,"utf8");
    return change(code, "const depth = patchDepth(bend);",
      "const depth = patchDepth(bend, 0.24 + (PATCH_DEPTH - 0.24) * Math.min(1, Math.max(0, (pavedAt - 12) / 16)));");
  }
}

export function coastalWorld() {
  return {
    name: "port-ashford-coast",
    enforce: "pre",
    load(id) {
      // Vite versions engine imports on a fresh dev checkout. Keep the
      // shader slots and their TypeScript uniforms on the same build path.
      const moduleId = id.replace(/\?v=[a-z0-9]+$/i, "");
      if (moduleId.endsWith(".ts") && moduleId.includes("/engine/src/")) return engineModule(moduleId);
      const weatherPiece = name => {
        const path = resolve(src,"game/weather",name+".wgsl");
        this.addWatchFile(path);
        return readFileSync(path,"utf8");
      };
      // Distort the finished scene. Bending depth UVs would interpolate
      // sky (zero) with treetops, pulling their ink back into the foreground.
      if (id.endsWith("/engine/src/game/shaders/post/grade.fragment.wgsl?raw")) {
        const source = readFileSync(id.split("?")[0],"utf8");
        return "export default "+JSON.stringify(change(source,"let vUV=input.vUV;",weatherPiece("refraction")));
      }
      // The nearest point in the edge filter owns both halves of a stroke.
      // Fade distant contrast even on Low, where there is no air composite.
      const lowInk = id.endsWith("/engine/src/game/shaders/post/lineOnly.fragment.wgsl?raw");
      if (lowInk || id.endsWith("/engine/src/game/shaders/post/finishLine.wgsl?raw")) {
        let source = readFileSync(id.split("?")[0],"utf8");
        if (lowInk) {
          source = change(source,
            "return vec4<f32>(mix(c.rgb,c.rgb*u.finishLine.xyz,${lineMeasure}*u.finishLine.w),c.a);",
            weatherPiece("horizon"));
        }
        const bank = lowInk ? "u.coastBank" : "u.coast.x";
        return "export default "+JSON.stringify(change(source,
          "return vec2<f32>(pow(far.z,t),mix(1.0,far.w,t));", `
  let metres=1.0/max(largest,1e-9);
  let contrast=exp(-${bank}*max(metres-5.0,0.0)*${lowInk ? "0.049" : "0.030"});
  return vec2<f32>(pow(far.z,t),mix(1.0,far.w,t)*contrast);`));
      }
      if (id.includes("/engine/src/game/shaders/rainSplash/") && id.endsWith(".wgsl?raw")) {
        const file = id.split("?")[0];
        let source = readFileSync(file,"utf8");
        if (file.endsWith("/varyings.wgsl")) {
          source = change(source,"@location(3)splashUv:vec2<f32>",
            "@location(3)splashUv:vec2<f32>,@location(4)impact:vec4f");
        } else if (file.endsWith("/disc.wgsl") || file.endsWith("/wedge.wgsl")) {
          source = change(source,"let sXZ=", "var sXZ=");
        } else if (file.endsWith("/rainSplash.vertex.wgsl")) {
          source = change(source, "${place}", "${place}\n"+weatherPiece("impact.place"));
          source = change(source, "let positionUpdated=sp+(sRight*input.position.x+sUp*input.position.y)*sSize;",
            weatherPiece("impact.vertex"));
          // Keep the engine's map/sea rejection, rain intensity, sun and lamp.
          source = change(source, "out.splashPhase=sPhase;", `
            if(u.splashFocus.z>0.5){
              let through=select(1.0,sTex.g,sTex.b>0.0);
              out.splashAlpha*=proximity*through*mix(1.42,2.33,splashSeed.w)*smoothstep(0.18,0.52,sDist);
            }
            out.splashPhase=sPhase;`);
        } else if (file.endsWith("/rainSplash.fragment.wgsl")) {
          source = change(source,"let emissiveColor=u.splashEmissive;",
            "let emissiveColor=mix(u.splashEmissive,vec3f(0.86,0.93,1.0),select(0.0,0.65,input.impact.x>0.0));");
          source = change(source,"color.a*=sRing*input.splashAlpha;",weatherPiece("impact.fragment"));
        } else return;
        return "export default "+JSON.stringify(source);
      }
      if (!(id.endsWith("/engine/src/game/shaders/rain/rain.vertex.wgsl?raw") || id.endsWith("/engine/src/game/shaders/forest/moss.wgsl?raw") || id.endsWith("/engine/src/game/shaders/post/farSoft.fragment.wgsl?raw") || id.endsWith("/engine/src/game/shaders/forest/foliage.wgsl?raw") || id.includes("/engine/src/game/shaders/terrain/") || id.includes("/engine/src/game/shaders/sea/")) || !id.endsWith(".wgsl?raw")) return;
      const file = id.split("?")[0];
      const piece = name => {
        const path = resolve(src,"highwayVerge",name+".wgsl");
        this.addWatchFile(path);
        return readFileSync(path,"utf8");
      };
      let shader = readFileSync(file,"utf8");
      if (file.endsWith("/rain/rain.vertex.wgsl")) {
        // The same centre and fade limits apply to every corner of a drop.
        // Skip the lamp, cover read and rasterization when its alpha is zero.
        shader = change(shader, "let rView=rToCam/rDist;", [
          "if(rDist<=${rainFadeNear0} || rDist>=${rainFadeFar1} || (drip && input.world1.y>=u.rainDripShown)){",
          "  out.position=vec4f(2.0,2.0,2.0,1.0); return out;",
          "}",
          "let rView=rToCam/rDist;",
        ].join("\n"));
        shader = change(shader,
          "out.position=select(scene.viewProjection*worldPos,vec4<f32>(2.0,2.0,2.0,1.0),drip&&input.world1.y>=u.rainDripShown);",
          "out.position=scene.viewProjection*worldPos;");
      } else if (file.endsWith("/post/farSoft.fragment.wgsl")) {
        shader = change(shader,"@fragment fn postFragment",weatherPiece("marine")+"\n@fragment fn postFragment");
        shader = change(shader,"${airCall}${lineCall}",[
          piece("forestAir"), weatherPiece("front"), "${airCall}${lineCall}",
          "col=mix(col,coastAir.rgb,coastAir.a);"
        ].join("\n"));
      } else if (file.endsWith("/forest/moss.wgsl")) {
        shader=change(shader,"${contact}",piece("wood")+"\n${contact}");
      } else if (file.endsWith("/forest/foliage.wgsl")) {
        const wind = shader.indexOf("  let fM=");
        const bend = shader.indexOf("  if(material.foliageFlags.y");
        const body = shader.indexOf("    for(var i:i32");
        const push = shader.indexOf("${pushers}");
        if (!(wind>0 && bend>wind && body>bend && push>body)) throw Error("Foliage shader layout changed");
        shader = shader.slice(0,wind) + piece("foliageWind") + shader.slice(bend,body) + piece("brush") + shader.slice(push) + "\n" + piece("grassPigment");
      } else if (file.endsWith("/sea/lights.wgsl")) {
        shader = change(shader,"surfaceAlbedo=mix(surfaceAlbedo,vec3<f32>(wFoamWhite),wFoam);",piece("foam"));
        shader = change(shader,"N=normalize(mix(N,vec3<f32>(0.0,1.0,0.0),wFoam));",
          "");
      } else if (file.includes("/shaders/sea/")) return;
      else if (file.endsWith("/defs.wgsl")) shader += "\n"+piece("field");
      else if (file.endsWith("/mainBegin.wgsl")) shader += "\n"+piece("grassBegin");
      else if (file.endsWith("/farLight.wgsl")) shader += "\n"+piece("grassLight");
      else if (file.endsWith("/blend.wgsl")) {
        const from=shader.indexOf("  surfaceAlbedo=mix(surfaceAlbedo,terrainTuft,");
        const to=shader.indexOf("  let fcFw=",from);
        if(from<0 || to<0) throw Error("Coastal turf blend changed");
        shader=shader.slice(0,from)+piece("turfBase")+piece("sward")+shader.slice(to);
        shader=change(shader,"farCoverWeight(input.vTerrainCover,input.vTerrainW2.z,dist);",
          "farCoverWeight(input.vTerrainCover,input.vTerrainW2.z,dist)*(1.0-openGrass);");
        const endRock = "terrainLayerF02.x*w4;";
        shader = change(shader,endRock,endRock+"\n"+piece("bedrock")+"\n"+piece("talus"));
      } else if (file.endsWith("/road.wgsl")) {
        const a = shader.indexOf("let rVerge=");
        const b = shader.indexOf("let rRelief=");
        if (a<0 || b<a) throw Error("Road material changed");
        shader = shader.slice(0,a)+piece("shoulder")+shader.slice(b);
        shader = change(shader,"surfaceAlbedo=rCol;",piece("wear"));
      } else return;
      return "export default "+JSON.stringify(shader);
    }
  };
}
