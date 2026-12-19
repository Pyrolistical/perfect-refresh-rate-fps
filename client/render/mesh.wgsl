override NEAR: f32;

const CONTRAST = 0.5;

@group(0) @binding(0) var<uniform> transform: mat4x4f;

struct Surface {
  @builtin(position) position: vec4f,
  @location(0) colour: vec3f,
  @location(1) tile: vec2f,
  @location(2) distance: f32,
}

@vertex
fn vertex(
  @location(0) position: vec3f,
  @location(1) colour: vec3f,
  @location(2) tile: vec2f,
) -> Surface {
  let clip = transform * vec4f(position, 1.0);
  return Surface(clip, colour, tile, clip.w);
}

fn checker(tile: vec2f) -> f32 {
  let width = max(max(abs(dpdx(tile)), abs(dpdy(tile))), vec2f(0.001));
  let before = abs(fract((tile - 0.5 * width) * 0.5) - 0.5);
  let after = abs(fract((tile + 0.5 * width) * 0.5) - 0.5);
  let edge = 2.0 * (before - after) / width;
  return 0.5 - 0.5 * edge.x * edge.y;
}

struct Fragment {
  @builtin(frag_depth) depth: f32,
  @location(0) colour: vec4f,
}

@fragment
fn fragment(in: Surface) -> Fragment {
  return Fragment(
    saturate(NEAR / in.distance),
    vec4f(in.colour * (1.0 - CONTRAST * checker(in.tile)), 1.0),
  );
}
