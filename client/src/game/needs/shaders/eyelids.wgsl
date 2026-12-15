// The player's own eyelids over the view: an upper and a lower lid with soft edges, more open in the middle than at the corners, meeting a little below none-open
// (`../eyelids.ts`). `closed` runs from 0 (open) to 1 (shut, wholly black). The colour is premultiplied by its cover.

struct Lids {
  closed: f32,
};

@group(0) @binding(0) var<uniform> lids: Lids;

struct Out {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> Out {
  // One triangle over the whole view; uv is (0, 0) at the top left.
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var out: Out;
  out.at = vec4f(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
  out.uv = p;
  return out;
}

@fragment
fn fs(in: Out) -> @location(0) vec4f {
  let c = clamp(lids.closed, 0.0, 1.0);
  let x = in.uv.x * 2.0 - 1.0;
  // The lids' edges: far off the view when open, meeting about the middle when shut; the corners close first.
  let bow = (0.26 * (1.0 - c) + 0.03) * x * x;
  let upper = mix(-0.42, 0.53, c) + bow;
  let lower = mix(1.42, 0.47, c) - bow;
  let soft = 0.14 * (1.0 - c) + 0.035;
  let above = 1.0 - smoothstep(upper - soft, upper + soft, in.uv.y);
  let below = smoothstep(lower - soft, lower + soft, in.uv.y);
  let lid = max(above, below);
  // Heavy eyes dim what is still seen, and the last of the way is wholly black.
  let cover = max(max(lid, 0.35 * c * c), smoothstep(0.86, 1.0, c));
  // A little warmth of light through the skin along the lids' edges, gone as they shut.
  let rim = lid * (1.0 - lid) * 4.0 * (1.0 - smoothstep(0.7, 1.0, c));
  let colour = vec3f(0.07, 0.022, 0.014) * rim;
  return vec4f(colour * cover, cover);
}
