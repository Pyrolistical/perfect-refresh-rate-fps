const REACH = 32.0;
const LIGHT = vec3f(0.95);
const DARK = vec3f(0.01, 0.01, 0.02);
const GUESS = 1.0;
const CONFIRMED = 2.0;
const REFUSED = 3.0;

struct Crosshair {
  size: vec2f,
  scale: f32,
  mark: f32,
}

@group(0) @binding(0) var<uniform> crosshair: Crosshair;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u)) * 2.0 - 1.0;
  return vec4f(corner * REACH * crosshair.scale * 2.0 / crosshair.size, 1.0, 1.0);
}

fn arm(place: vec2f) -> f32 {
  let along = max(place.x, place.y);
  let across = min(place.x, place.y);
  return max(abs(along - 7.0) - 3.0, across - 1.0);
}

fn mark(place: vec2f) -> f32 {
  let outward = (place.x + place.y) * 0.7071;
  let band = abs(outward - 18.0) - 3.5;
  let outline = abs(band) - 0.75;
  let strike = max(abs(place.x - place.y) * 0.7071 - 1.0, abs(outward - 18.0) - 8.0);
  if crosshair.mark == GUESS {
    return outline;
  }
  if crosshair.mark == CONFIRMED {
    return band - 0.75;
  }
  if crosshair.mark == REFUSED {
    return min(outline, strike);
  }
  return REACH;
}

@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let place = abs(position.xy - crosshair.size * 0.5) / crosshair.scale;
  let distance = min(arm(place), mark(place));
  let light = saturate(0.5 - distance * crosshair.scale);
  let cover = saturate(0.5 - (distance - 1.0) * crosshair.scale);
  return vec4f(mix(DARK, LIGHT, light) * cover, cover);
}
