override SPACING: u32;
override STRETCHED: u32;

const THRESHOLD = 1.0;
const TINT = 0.7;
const SURFACE = 1u;
const BEHIND = 0.001;
const YIELD = 0.999;
const MARGIN = 1.01;

struct Reprojection {
  transform: mat4x4f,
  tint: vec4f,
  half_size: vec2f,
}

struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) place: vec2f,
  @location(1) depth: f32,
}

struct Fragment {
  @builtin(frag_depth) depth: f32,
  @location(0) colour: vec4f,
  @location(1) kind: u32,
}

@group(0) @binding(0) var<uniform> reprojection: Reprojection;
@group(0) @binding(1) var depth_cache: texture_depth_2d;
@group(0) @binding(2) var colour_cache: texture_2d<f32>;
@group(0) @binding(3) var linear: sampler;

fn grid() -> vec2i {
  return vec2i((textureDimensions(depth_cache) - 1u) / SPACING + 1u);
}

fn cached(corner: vec2i) -> f32 {
  let inside = clamp(corner, vec2i(0), grid() - 1);
  return textureLoad(depth_cache, inside * i32(SPACING), 0);
}

fn warp(place: vec2f, depth: f32) -> vec4f {
  let clip = place * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  return reprojection.transform * vec4f(clip, depth, 1.0);
}

fn occluder(corner: vec2i, own: f32) -> f32 {
  var nearest = 1.0;
  var found = false;
  for (var index = 0; index < 9; index += 1) {
    let step = vec2i(index % 3, index / 3) - 1;
    if all(step == vec2i(0)) {
      continue;
    }
    let beside = cached(corner + step);
    let extended = 2.0 * beside - cached(corner + 2 * step);
    let expected = 2.0 * own - cached(corner - step);
    if extended > own * MARGIN && beside > expected * MARGIN {
      nearest = min(nearest, extended);
      found = true;
    }
  }
  return select(own, nearest, found);
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Vertex {
  let columns = u32(grid().x);
  let corner = vec2i(vec2u(index % columns, index / columns));
  let place = (vec2f(corner) * f32(SPACING) + 0.5) / vec2f(textureDimensions(depth_cache));
  let depth = occluder(corner, cached(corner));
  return Vertex(warp(place, depth), place, depth);
}

@fragment
fn fragment(in: Vertex) -> Fragment {
  let pixel = vec2u(in.place * vec2f(textureDimensions(depth_cache)));
  let own = textureLoad(depth_cache, pixel, 0);
  let clip = warp(in.place, own);
  let place = (clip.xy / max(clip.w, BEHIND) * vec2f(1.0, -1.0) + 1.0) * reprojection.half_size;
  let stretched = distance(place, in.position.xy) > THRESHOLD;
  let depth = select(own, min(own, in.depth) * YIELD, stretched);
  let colour = textureSampleLevel(colour_cache, linear, in.place, 0.0).rgb;
  let tint = reprojection.tint.a * TINT * f32(stretched);
  return Fragment(
    saturate(depth / max(warp(in.place, depth).w, BEHIND)),
    vec4f(mix(colour, reprojection.tint.rgb, tint), 1.0),
    select(SURFACE, STRETCHED, stretched),
  );
}
