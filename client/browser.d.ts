declare module "*.wgsl" {
  const source: string;
  export default source;
}

declare const GPUBufferUsage: {
  readonly COPY_DST: number;
  readonly COPY_SRC: number;
  readonly INDEX: number;
  readonly MAP_READ: number;
  readonly STORAGE: number;
  readonly UNIFORM: number;
  readonly VERTEX: number;
};

declare const GPUTextureUsage: {
  readonly COPY_DST: number;
  readonly COPY_SRC: number;
  readonly RENDER_ATTACHMENT: number;
  readonly TEXTURE_BINDING: number;
};

interface Keyboard {
  readonly lock: () => Promise<void>;
}

interface Navigator {
  readonly keyboard: Keyboard;
}

declare const GPUMapMode: {
  readonly READ: number;
};
