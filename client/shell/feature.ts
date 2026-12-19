const FEATURE: readonly (readonly [string, () => string])[] = [
  ["WebAssembly", () => typeof WebAssembly],
  ["workers", () => typeof Worker],
  [
    "a canvas drawn from a worker",
    () => typeof document.createElement("canvas").transferControlToOffscreen,
  ],
  ["WebGPU", () => typeof navigator.gpu],
  ["fullscreen", () => typeof document.documentElement.requestFullscreen],
  ["pointer lock", () => typeof document.documentElement.requestPointerLock],
  ["keyboard lock", () => typeof navigator.keyboard],
  [
    "pointerrawupdate",
    () => typeof document.documentElement.onpointerrawupdate,
  ],
  [
    "coalesced pointer events",
    () => typeof new PointerEvent("pointermove").getCoalescedEvents,
  ],
];

function absent(name: string): Error {
  return new Error(`This browser is missing ${name}`);
}

export async function requireFeature(): Promise<GPUAdapter> {
  if (!isSecureContext) {
    throw absent("a secure context, HTTPS");
  }
  const missing = FEATURE.find(([, kind]) => kind() === "undefined");
  if (missing !== undefined) {
    throw absent(missing[0]);
  }
  const adapter = await navigator.gpu.requestAdapter();
  if (adapter === null) {
    throw absent("a WebGPU adapter");
  }
  return adapter;
}
