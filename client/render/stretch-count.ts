import { background } from "../../library/error";
import shader from "./count.wgsl" with { type: "text" };

const WORKGROUP = 16;
const BYTES = 4;
const FLIGHT = 2;

interface Request {
  kind: GPUTexture;
  counted: (share: number) => void;
}

export class StretchCount {
  private readonly idle: GPUBuffer[] = [];
  private bound: { kind: GPUTexture; group: GPUBindGroup } | undefined;
  private newest: Promise<number> = Promise.resolve(0);
  private flight = 0;
  private owed: Request | undefined;

  private constructor(
    private readonly device: GPUDevice,
    private readonly pipeline: GPUComputePipeline,
    private readonly total: GPUBuffer,
    private readonly failed: (message: string) => void,
  ) {}

  static async create(
    device: GPUDevice,
    stretched: number,
    failed: (message: string) => void,
  ): Promise<StretchCount> {
    const pipeline = await device.createComputePipelineAsync({
      layout: "auto",
      compute: {
        module: device.createShaderModule({ code: shader }),
        constants: { STRETCHED: stretched },
      },
    });
    const total = device.createBuffer({
      size: BYTES,
      usage:
        GPUBufferUsage.STORAGE |
        GPUBufferUsage.COPY_SRC |
        GPUBufferUsage.COPY_DST,
    });
    return new StretchCount(device, pipeline, total, failed);
  }

  offer(request: Request): void {
    if (this.flight < FLIGHT) {
      this.owed = undefined;
      this.submit(request);
      return;
    }
    this.owed = request;
  }

  async settled(): Promise<number> {
    if (this.owed !== undefined) {
      this.submit(this.owed);
      this.owed = undefined;
    }
    return await this.newest;
  }

  private submit({ kind, counted }: Request): void {
    this.flight += 1;
    const encoder = this.device.createCommandEncoder();
    const buffer =
      this.idle.pop() ??
      this.device.createBuffer({
        size: BYTES,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
    encoder.clearBuffer(this.total);
    const pass = encoder.beginComputePass();
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.group(kind));
    pass.dispatchWorkgroups(
      Math.ceil(kind.width / WORKGROUP),
      Math.ceil(kind.height / WORKGROUP),
    );
    pass.end();
    encoder.copyBufferToBuffer(this.total, 0, buffer, 0, BYTES);
    this.device.queue.submit([encoder.finish()]);
    this.newest = this.collect(buffer, kind.width * kind.height, counted);
    void background(this.newest, this.failed);
  }

  private group(kind: GPUTexture): GPUBindGroup {
    if (this.bound?.kind !== kind) {
      this.bound = {
        kind,
        group: this.device.createBindGroup({
          layout: this.pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: kind.createView() },
            { binding: 1, resource: { buffer: this.total } },
          ],
        }),
      };
    }
    return this.bound.group;
  }

  private async collect(
    buffer: GPUBuffer,
    pixel: number,
    counted: (share: number) => void,
  ): Promise<number> {
    await buffer.mapAsync(GPUMapMode.READ);
    const [total = 0] = new Uint32Array(buffer.getMappedRange());
    buffer.unmap();
    this.idle.push(buffer);
    this.flight -= 1;
    const share = total / pixel;
    counted(share);
    return share;
  }
}
