/**
 * The eyelids over the view as the player goes to sleep and wakes: `shaders/eyelids.wgsl` drawn on its own canvas over the game's, with its own WebGPU device (the game's is
 * the engine's alone), and a light blur of the view behind for heavy eyes. Asked for ahead (`ready`, as the player comes into the lodging or during a resumed game's load),
 * since a device and a pipeline take a moment; drawn only when how shut the eyes are changes. Until it is made, or where it cannot be, a plain black layer fades instead.
 */
import source from "./shaders/eyelids.wgsl?raw";

/** The blur of the view behind the lids as they shut (CSS px), and the canvas's resolution against the view's (the lids are soft). */
const DROWSY_BLUR = 3, SCALE = 0.5;
/** `GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST`, by number: the DOM's types declare the interfaces and not these constants. */
const UNIFORM_USAGE = 0x40 | 0x08;

export type Eyelids = {
  /** Makes the device and the pipeline, once. */
  ready(): void;
  /** How shut the eyes are, 0 (open: hidden) to 1 (black). */
  set(closed: number): void;
  dispose(): void;
};

/** The layer in `parent`, before `before` so the HUD's lines stay over it. */
export function createEyelids(parent: HTMLElement, before: Node | null): Eyelids {
  const layer = document.createElement("div");
  layer.className = "eyelids";
  layer.style.cssText = "position:absolute;inset:0;pointer-events:none;display:none;";
  const plain = document.createElement("div");
  plain.style.cssText = "position:absolute;inset:0;background:#000;";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
  layer.append(plain, canvas);
  parent.insertBefore(layer, before);

  let closed = 0;
  let asked = false;
  let gone = false;
  let device: GPUDevice | null = null;
  let draw: ((value: number) => void) | null = null;
  let blur = "";

  const paint = (): void => {
    if (closed <= 0) {
      layer.style.display = "none";
      return;
    }
    layer.style.display = "block";
    const px = closed >= 1 ? "" : `blur(${(DROWSY_BLUR * closed).toFixed(1)}px)`;
    if (px !== blur) {
      blur = px;
      layer.style.setProperty("backdrop-filter", px);
      layer.style.setProperty("-webkit-backdrop-filter", px);
    }
    if (draw === null) {
      plain.style.display = "block";
      plain.style.opacity = String(closed * closed * (3 - 2 * closed));
      return;
    }
    plain.style.display = "none";
    draw(closed);
  };

  const make = async (): Promise<void> => {
    const gpu = typeof navigator === "undefined" ? undefined : navigator.gpu;
    const adapter = await gpu?.requestAdapter();
    if (gpu === undefined || adapter === null || adapter === undefined || gone) return;
    const made = await adapter.requestDevice();
    if (gone) {
      made.destroy();
      return;
    }
    device = made;
    const context = canvas.getContext("webgpu") as GPUCanvasContext | null;
    if (context === null) return;
    const format = gpu.getPreferredCanvasFormat();
    context.configure({ device: made, format, alphaMode: "premultiplied" });
    const module = made.createShaderModule({ code: source });
    const pipeline = await made.createRenderPipelineAsync({ layout: "auto", vertex: { module }, fragment: { module, targets: [{ format }] } });
    const uniform = made.createBuffer({ size: 16, usage: UNIFORM_USAGE });
    const group = made.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniform } }] });
    const value = new Float32Array(4);
    // A lost device (the graphics process restarted) leaves the plain layer.
    void made.lost.then(() => {
      draw = null;
      if (!gone) paint();
    });
    if (gone) return;
    draw = (v) => {
      const w = Math.max(1, Math.round(canvas.clientWidth * SCALE));
      const h = Math.max(1, Math.round(canvas.clientHeight * SCALE));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      value[0] = v;
      made.queue.writeBuffer(uniform, 0, value);
      const encoder = made.createCommandEncoder();
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }] });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.draw(3);
      pass.end();
      made.queue.submit([encoder.finish()]);
    };
    paint();
  };

  return {
    ready() {
      if (asked) return;
      asked = true;
      make().catch((error: unknown) => console.warn("the eyelids could not be made, a plain fade stands in:", error));
    },
    set(next) {
      if (next === closed) return;
      closed = next;
      if (next > 0) this.ready();
      paint();
    },
    dispose() {
      gone = true;
      draw = null;
      device?.destroy();
      layer.remove();
    },
  };
}
