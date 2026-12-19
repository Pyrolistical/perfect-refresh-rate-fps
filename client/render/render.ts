import type {
  Difference,
  Picture,
  RenderFigure,
  RenderRequest,
} from "../interface/renderer";
import { Cadence } from "./cadence";
import { clipped } from "./clip";
import { BEYOND, CLEAR, type Colour, STRETCHED } from "./colour";
import crosshairShader from "./crosshair.wgsl" with { type: "text" };
import { largestDifference, outside } from "./difference";
import { arena, FLOATS, target, type Triangle, weapon } from "./mesh";
import meshShader from "./mesh.wgsl" with { type: "text" };
import reprojectShader from "./reproject.wgsl" with { type: "text" };
import { StretchCount } from "./stretch-count";
import { focal, NEAR, View, type Window } from "./view";

const FORMAT = {
  picture: "rgba8unorm",
  colour: "rgba8unorm-srgb",
  depth: "depth32float",
  kind: "r8uint",
} as const;
const KIND = { stretched: 2 } as const;
const MARK = { guess: 1, confirmed: 2, refused: 3 } as const;
const SLOT = {
  view: 0,
  target: 1,
  weapon: 2,
  reprojection: 3,
  crosshair: 4,
} as const;
const SLOT_BYTES = 256;
const ROW_BYTES = 256;
const OVERSCAN = 1.25;
const SPACING = 4;
const STALE = 250_000;
const BAR = 11;
const CLIPPED = 5;

interface Mesh {
  buffer: GPUBuffer;
  count: number;
}

interface Pipeline {
  mesh: GPURenderPipeline;
  reproject: GPURenderPipeline;
  crosshair: GPURenderPipeline;
}

interface Surface {
  texture: GPUTexture;
  view: GPUTextureView;
}

interface Stage {
  picture: Surface;
  depth: Surface;
}

interface Screen extends Stage {
  kind: Surface;
}

interface Rendered {
  view: View;
  time: number;
}

interface Cache {
  colour: Surface;
  depth: Surface;
  index: GPUBuffer;
  bind: GPUBindGroup;
}

interface Last {
  request: RenderRequest;
  from: View | undefined;
}

function clear([r, g, b]: Colour): GPUColor {
  return { r, g, b, a: 1 };
}

function gridIndex(width: number, height: number): Uint32Array<ArrayBuffer> {
  const columns = (width - 1) / SPACING + 1;
  const rows = (height - 1) / SPACING + 1;
  const index = new Uint32Array((columns - 1) * (rows - 1) * 6);
  let next = 0;
  for (let row = 0; row < rows - 1; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const corner = row * columns + column;
      const below = corner + columns;
      index.set(
        [corner, corner + 1, below + 1, corner, below + 1, below],
        next,
      );
      next += 6;
    }
  }
  return index;
}

function slice(buffer: GPUBuffer, slot: number): GPUBufferBinding {
  return { buffer, offset: slot * SLOT_BYTES, size: SLOT_BYTES };
}

function viewOf(
  { frame, field }: RenderRequest,
  { width, height }: GPUTexture,
  window: Window = { left: 0, top: 0, width, height },
): View {
  return View.of(frame.camera, [width, height], focal(height, field), window);
}

function overscan(length: number): number {
  return Math.ceil((length * OVERSCAN - 1) / SPACING) * SPACING + 1;
}

export class StageRenderer {
  private readonly cadence = new Cadence();
  private presented = 0;
  private full = 0;
  private stretched = 0;
  private screen: Screen | undefined;
  private cache: Cache | undefined;
  private rendered: Rendered | undefined;
  private last: Last | undefined;

  private constructor(
    private readonly device: GPUDevice,
    private readonly canvas: HTMLCanvasElement,
    private readonly context: GPUCanvasContext,
    private readonly pipeline: Pipeline,
    private readonly arena: { scene: readonly Triangle[]; buffer: GPUBuffer },
    private readonly mesh: Record<"target" | "weapon", Mesh>,
    private readonly uniform: GPUBuffer,
    private readonly bind: Record<"view" | "target" | "weapon", GPUBindGroup>,
    private readonly overlay: GPUBindGroup,
    private readonly sampler: GPUSampler,
    private readonly count: StretchCount,
    private readonly failure: string[],
  ) {}

  static async create(
    device: GPUDevice,
    canvas: HTMLCanvasElement,
  ): Promise<StageRenderer> {
    const failure: string[] = [];
    device.addEventListener("uncapturederror", ({ error }) => {
      failure.push(error.message);
    });
    void StageRenderer.watch(device, failure);
    const context = canvas.getContext("webgpu");
    if (!(context instanceof GPUCanvasContext)) {
      throw new Error("the canvas gives no webgpu context");
    }
    context.configure({
      device,
      format: FORMAT.picture,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST,
    });
    const [pipeline, count] = await Promise.all([
      StageRenderer.pipeline(device),
      StretchCount.create(device, KIND.stretched, (message) => {
        failure.push(message);
      }),
    ]);
    const uniform = device.createBuffer({
      size: Object.keys(SLOT).length * SLOT_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const usage = GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST;
    const mesh = (triangle: readonly Triangle[]): Mesh => {
      const vertex = new Float32Array(triangle.flat(2));
      const buffer = device.createBuffer({ size: vertex.byteLength, usage });
      device.queue.writeBuffer(buffer, 0, vertex);
      return { buffer, count: triangle.length * 3 };
    };
    const scene = arena();
    const bind = (slot: number) =>
      device.createBindGroup({
        layout: pipeline.mesh.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: slice(uniform, slot) }],
      });
    return new StageRenderer(
      device,
      canvas,
      context,
      pipeline,
      {
        scene,
        buffer: device.createBuffer({
          size:
            scene.length *
            3 *
            FLOATS *
            CLIPPED *
            Float32Array.BYTES_PER_ELEMENT,
          usage,
        }),
      },
      { target: mesh(target()), weapon: mesh(weapon()) },
      uniform,
      {
        view: bind(SLOT.view),
        target: bind(SLOT.target),
        weapon: bind(SLOT.weapon),
      },
      device.createBindGroup({
        layout: pipeline.crosshair.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: slice(uniform, SLOT.crosshair) }],
      }),
      device.createSampler({ magFilter: "linear", minFilter: "linear" }),
      count,
      failure,
    );
  }

  private static async pipeline(device: GPUDevice): Promise<Pipeline> {
    const mesh = device.createShaderModule({ code: meshShader });
    const reproject = device.createShaderModule({ code: reprojectShader });
    const crosshair = device.createShaderModule({ code: crosshairShader });
    const solid: GPUPrimitiveState = {
      topology: "triangle-list",
      cullMode: "back",
    };
    const [meshPipeline, reprojectPipeline, crosshairPipeline] =
      await Promise.all([
        device.createRenderPipelineAsync({
          layout: "auto",
          vertex: {
            module: mesh,
            buffers: [
              {
                arrayStride: FLOATS * Float32Array.BYTES_PER_ELEMENT,
                attributes: [
                  { shaderLocation: 0, offset: 0, format: "float32x3" },
                  { shaderLocation: 1, offset: 12, format: "float32x3" },
                  { shaderLocation: 2, offset: 24, format: "float32x2" },
                ],
              },
            ],
          },
          fragment: {
            module: mesh,
            constants: { NEAR },
            targets: [{ format: FORMAT.colour }],
          },
          primitive: solid,
          depthStencil: {
            format: FORMAT.depth,
            depthWriteEnabled: true,
            depthCompare: "greater",
          },
        }),
        device.createRenderPipelineAsync({
          layout: "auto",
          vertex: {
            module: reproject,
            constants: { SPACING },
          },
          fragment: {
            module: reproject,
            constants: { STRETCHED: KIND.stretched },
            targets: [{ format: FORMAT.colour }, { format: FORMAT.kind }],
          },
          depthStencil: {
            format: FORMAT.depth,
            depthWriteEnabled: true,
            depthCompare: "greater-equal",
          },
        }),
        device.createRenderPipelineAsync({
          layout: "auto",
          vertex: { module: crosshair },
          fragment: {
            module: crosshair,
            targets: [
              {
                format: FORMAT.colour,
                blend: {
                  color: { dstFactor: "one-minus-src-alpha" },
                  alpha: { dstFactor: "one-minus-src-alpha" },
                },
              },
            ],
          },
          primitive: { topology: "triangle-strip" },
          depthStencil: {
            format: FORMAT.depth,
            depthWriteEnabled: false,
            depthCompare: "greater-equal",
          },
        }),
      ]);
    return {
      mesh: meshPipeline,
      reproject: reprojectPipeline,
      crosshair: crosshairPipeline,
    };
  }

  present(request: RenderRequest): RenderFigure {
    const { time, cap } = request;
    const screen = this.stage();
    const picture = screen.picture.texture;
    this.presented += 1;
    if (cap === null) {
      this.cadence.stop();
      this.rendered = undefined;
      this.stretched = 0;
      this.full += 1;
      this.last = { request, from: undefined };
      this.submit((encoder) => {
        const view = viewOf(request, picture);
        this.environment(encoder, view, screen);
        this.fresh(encoder, request, view, screen);
        this.show(encoder, picture);
      });
      return this.figure(0);
    }
    const cache = this.cached(picture);
    const due = this.cadence.due(time, cap);
    const cached = this.rendered;
    const reuse = cached !== undefined && time - cached.time <= STALE;
    const rendered = reuse ? cached : this.renew(request, cache, picture);
    this.last = { request, from: rendered.view };
    this.submit((encoder) => {
      this.generate(encoder, request, rendered.view, cache, screen);
      this.show(encoder, picture);
    });
    if (due && reuse) {
      this.renew(request, cache, picture);
    }
    this.count.offer({
      kind: screen.kind.texture,
      counted: (share) => {
        this.stretched = share;
      },
    });
    return this.figure(time - rendered.time);
  }

  async submitted(): Promise<void> {
    await this.device.queue.onSubmittedWorkDone();
  }

  async read(): Promise<{ picture: Picture; stretched: number }> {
    const { texture } = this.stage().picture;
    const { width, height } = texture;
    const [rgba, stretched] = await Promise.all([
      this.copy(texture, 4),
      this.last?.from === undefined ? 0 : this.count.settled(),
    ]);
    return { picture: { width, height, rgba }, stretched };
  }

  async difference(): Promise<Difference | null> {
    if (this.last?.from === undefined) {
      return null;
    }
    const { request, from } = this.last;
    const { picture, kind } = this.stage();
    const { width, height } = picture.texture;
    const view = viewOf(request, picture.texture);
    const full = this.textures(width, height);
    this.submit((encoder) => {
      this.environment(encoder, view, full);
    });
    const surface = this.copy(full.depth.texture, 4);
    this.submit((encoder) => {
      this.fresh(encoder, request, view, full);
    });
    const [generated, rendered, covered, depth] = await Promise.all([
      this.copy(picture.texture, 4),
      this.copy(full.picture.texture, 4),
      this.copy(kind.texture, 1),
      surface,
    ]);
    full.picture.texture.destroy();
    full.depth.texture.destroy();
    const largest = largestDifference(
      { width, height, rgba: generated },
      { width, height, rgba: rendered },
      covered,
      outside(view.reproject(from), new Float32Array(depth.buffer), width),
    );
    return { largest, bar: BAR };
  }

  error(): readonly string[] {
    return this.failure;
  }

  private static async watch(
    device: GPUDevice,
    failure: string[],
  ): Promise<void> {
    const { message } = await device.lost;
    failure.unshift(`the device was lost: ${message}`);
  }

  private figure(age: number): RenderFigure {
    const { presented, full, stretched } = this;
    return { age, presented, full, stretched };
  }

  private write(slot: number, value: Float32Array<ArrayBuffer>): void {
    this.device.queue.writeBuffer(this.uniform, slot * SLOT_BYTES, value);
  }

  private submit(record: (encoder: GPUCommandEncoder) => void): void {
    const encoder = this.device.createCommandEncoder();
    record(encoder);
    this.device.queue.submit([encoder.finish()]);
  }

  private renew(
    request: RenderRequest,
    cache: Cache,
    picture: GPUTexture,
  ): Rendered {
    const { width, height } = cache.colour.texture;
    const view = viewOf(request, picture, {
      left: -Math.floor((width - picture.width) / 2),
      top: -Math.floor((height - picture.height) / 2),
      width,
      height,
    });
    this.submit((encoder) => {
      this.environment(encoder, view, {
        picture: cache.colour,
        depth: cache.depth,
      });
    });
    this.full += 1;
    this.rendered = { view, time: request.time };
    return this.rendered;
  }

  private generate(
    encoder: GPUCommandEncoder,
    request: RenderRequest,
    from: View,
    cache: Cache,
    screen: Screen,
  ): void {
    const { picture, depth, kind } = screen;
    const view = viewOf(request, picture.texture);
    this.write(
      SLOT.reprojection,
      new Float32Array([
        ...from.reproject(view).flat(),
        ...STRETCHED,
        request.tint ? 1 : 0,
        picture.texture.width / 2,
        picture.texture.height / 2,
      ]),
    );
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: picture.view,
          clearValue: clear(request.tint ? BEYOND : CLEAR),
          loadOp: "clear",
          storeOp: "store",
        },
        { view: kind.view, loadOp: "clear", storeOp: "store" },
      ],
      depthStencilAttachment: {
        view: depth.view,
        depthClearValue: 0,
        depthLoadOp: "clear",
        depthStoreOp: "store",
      },
    });
    pass.setPipeline(this.pipeline.reproject);
    pass.setBindGroup(0, cache.bind);
    pass.setIndexBuffer(cache.index, "uint32");
    pass.drawIndexed(cache.index.size / Uint32Array.BYTES_PER_ELEMENT);
    pass.end();
    this.fresh(encoder, request, view, screen);
  }

  private environment(
    encoder: GPUCommandEncoder,
    view: View,
    { picture, depth }: Stage,
  ): void {
    const { scene, buffer } = this.arena;
    const vertex = clipped(scene, view.side());
    this.write(SLOT.view, view.world());
    this.device.queue.writeBuffer(buffer, 0, vertex);
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: picture.view,
          clearValue: clear(CLEAR),
          loadOp: "clear",
          storeOp: "store",
        },
      ],
      depthStencilAttachment: {
        view: depth.view,
        depthClearValue: 0,
        depthLoadOp: "clear",
        depthStoreOp: "store",
      },
    });
    this.solid(pass, { buffer, count: vertex.length / FLOATS }, "view");
    pass.end();
  }

  private fresh(
    encoder: GPUCommandEncoder,
    { frame, mark }: RenderRequest,
    view: View,
    { picture, depth }: Stage,
  ): void {
    this.write(SLOT.weapon, view.held());
    this.write(
      SLOT.crosshair,
      new Float32Array([
        depth.texture.width,
        depth.texture.height,
        devicePixelRatio,
        mark === null ? 0 : MARK[mark.kind],
      ]),
    );
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: picture.view, loadOp: "load", storeOp: "store" },
      ],
      depthStencilAttachment: {
        view: depth.view,
        depthLoadOp: "load",
        depthStoreOp: "discard",
      },
    });
    if (frame.target !== null) {
      const [x, y] = frame.target.position;
      this.write(SLOT.target, view.world([x, y, 0]));
      this.solid(pass, this.mesh.target, "target");
    }
    this.solid(pass, this.mesh.weapon, "weapon");
    pass.setPipeline(this.pipeline.crosshair);
    pass.setBindGroup(0, this.overlay);
    pass.draw(4);
    pass.end();
  }

  private solid(
    pass: GPURenderPassEncoder,
    { buffer, count }: Mesh,
    bind: keyof StageRenderer["bind"],
  ): void {
    pass.setPipeline(this.pipeline.mesh);
    pass.setBindGroup(0, this.bind[bind]);
    pass.setVertexBuffer(0, buffer);
    pass.draw(count);
  }

  private show(encoder: GPUCommandEncoder, texture: GPUTexture): void {
    encoder.copyTextureToTexture(
      { texture },
      { texture: this.context.getCurrentTexture() },
      [texture.width, texture.height],
    );
  }

  private async copy(
    texture: GPUTexture,
    bytes: number,
  ): Promise<Uint8Array<ArrayBuffer>> {
    const { width, height } = texture;
    const stride = Math.ceil((width * bytes) / ROW_BYTES) * ROW_BYTES;
    const buffer = this.device.createBuffer({
      size: stride * height,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const encoder = this.device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: stride }, [
      width,
      height,
    ]);
    this.device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const mapped = new Uint8Array(buffer.getMappedRange());
    const copied = new Uint8Array(width * height * bytes);
    for (let row = 0; row < height; row += 1) {
      copied.set(
        mapped.subarray(row * stride, row * stride + width * bytes),
        row * width * bytes,
      );
    }
    buffer.destroy();
    return copied;
  }

  private surface(
    descriptor: GPUTextureDescriptor,
    format = descriptor.format,
  ): Surface {
    const texture = this.device.createTexture(descriptor);
    return { texture, view: texture.createView({ format }) };
  }

  private textures(width: number, height: number): Stage {
    const size = [width, height];
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC;
    return {
      picture: this.surface(
        { size, format: FORMAT.picture, viewFormats: [FORMAT.colour], usage },
        FORMAT.colour,
      ),
      depth: this.surface({ size, format: FORMAT.depth, usage }),
    };
  }

  private stage(): Screen {
    const width = Math.max(
      1,
      Math.round(this.canvas.clientWidth * devicePixelRatio),
    );
    const height = Math.max(
      1,
      Math.round(this.canvas.clientHeight * devicePixelRatio),
    );
    if (
      this.screen?.picture.texture.width === width &&
      this.screen.picture.texture.height === height
    ) {
      return this.screen;
    }
    this.screen?.picture.texture.destroy();
    this.screen?.depth.texture.destroy();
    this.screen?.kind.texture.destroy();
    this.canvas.width = width;
    this.canvas.height = height;
    this.screen = {
      ...this.textures(width, height),
      kind: this.surface({
        size: [width, height],
        format: FORMAT.kind,
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT |
          GPUTextureUsage.TEXTURE_BINDING |
          GPUTextureUsage.COPY_SRC,
      }),
    };
    return this.screen;
  }

  private cached(picture: GPUTexture): Cache {
    const [width, height] = [overscan(picture.width), overscan(picture.height)];
    const size = [width, height];
    if (
      this.cache?.colour.texture.width === width &&
      this.cache.colour.texture.height === height
    ) {
      return this.cache;
    }
    this.cache?.colour.texture.destroy();
    this.cache?.depth.texture.destroy();
    this.cache?.index.destroy();
    this.rendered = undefined;
    const usage =
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const colour = this.surface({ size, format: FORMAT.colour, usage });
    const depth = this.surface({ size, format: FORMAT.depth, usage });
    const vertex = gridIndex(width, height);
    const index = this.device.createBuffer({
      size: vertex.byteLength,
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(index, 0, vertex);
    const bind = this.device.createBindGroup({
      layout: this.pipeline.reproject.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: slice(this.uniform, SLOT.reprojection) },
        { binding: 1, resource: depth.view },
        { binding: 2, resource: colour.view },
        { binding: 3, resource: this.sampler },
      ],
    });
    this.cache = { colour, depth, index, bind };
    return this.cache;
  }
}
