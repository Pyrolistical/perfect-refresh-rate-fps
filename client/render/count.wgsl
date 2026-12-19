override STRETCHED: u32;

@group(0) @binding(0) var kind: texture_2d<u32>;
@group(0) @binding(1) var<storage, read_write> total: atomic<u32>;

var<workgroup> tile: atomic<u32>;

@compute @workgroup_size(16, 16)
fn count(
  @builtin(global_invocation_id) pixel: vec3u,
  @builtin(local_invocation_index) index: u32,
) {
  if all(pixel.xy < textureDimensions(kind)) && textureLoad(kind, pixel.xy, 0).r == STRETCHED {
    atomicAdd(&tile, 1u);
  }
  workgroupBarrier();
  if index == 0u {
    atomicAdd(&total, atomicLoad(&tile));
  }
}
