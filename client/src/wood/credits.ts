import license from "../../../node_modules/three/LICENSE?raw";
import { episodeCredits } from "../game/credits.js";
import { TOWN_LAYERS } from "../game/town/townLayers.js";
import { CREDIT_WORDS } from "../mini/creditsWords.js";

const masonry = new Set(["planks_weathered", "stone", "roof_shingle", "metal_aged", "moss"]);

export function creditsEntries() {
  return [
    {
      id: "render.three",
      source: "Three.js",
      author: "three.js authors",
      license: "MIT",
      licenseUrl: "https://opensource.org/license/mit",
      url: "https://github.com/mrdoob/three.js",
      modified: false,
    },
    {
      id: "render.basis_universal",
      source: "Basis Universal texture transcoder",
      author: "Binomial LLC",
      license: "Apache-2.0",
      licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
      url: "https://github.com/BinomialLLC/basis_universal",
      modified: false,
    },
    ...episodeCredits([
      "tree.conifer_a", "understory.fern",
      "ground.forest_floor", "ground.forest_floor.normal", "ground.rock",
      "ambience.forest_birds", "ambience.surf_cove", "mine.air", "mine.drips",
      ...TOWN_LAYERS.flatMap(layer => masonry.has(layer.name) && layer.credit ? [layer.credit] : []),
    ]),
  ];
}

export function libraryNotices() {
  const details = document.createElement("details");
  details.className = "credit-notices";
  const summary = document.createElement("summary");
  summary.textContent = CREDIT_WORDS.licenses;
  const text = document.createElement("pre");
  text.textContent = license + "\nBasis Universal by Binomial LLC. Apache License 2.0.";
  const link = document.createElement("a");
  link.href = "https://www.apache.org/licenses/LICENSE-2.0";
  link.textContent = "Apache License 2.0";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  details.append(summary, text, link);
  return details;
}
