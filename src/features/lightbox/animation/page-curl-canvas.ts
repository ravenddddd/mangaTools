/**
 * Rasterized soft page-curl renderer for screen turns.
 *
 * A double-spread turn bends a physical leaf (old right page front, new left
 * page back) into a circular arc hinged at the spine and sweeps it onto the
 * left page; flat pages stay in DOM beneath it. A single-page turn curls one
 * page away inside its own box, carrying the same image on both faces. The
 * canvas is clipped to the page span, the WebGL context and buffers are reused
 * across turns, and shadows are painted on a reused low-resolution layer;
 * without a 2D context the turn falls back to a fade. Sheet model follows
 * StPageFlip's landscape book.
 *
 * @packageDocumentation
 */

/** Bounding box of a page in CSS pixels. */
export interface CurlBox {
  /** Left edge of the box, in CSS pixels */
  x: number;
  /** Top edge of the box, in CSS pixels */
  y: number;
  /** Width of the box, in CSS pixels */
  w: number;
  /** Height of the box, in CSS pixels */
  h: number;
}

/** Parameters controlling the raster page-curl geometry and shading. */
export interface CurlTuning {
  /** Peak curl wrap angle at mid-turn, in radians before the sin envelope */
  phi: number;
  /** Number of texture strips the sheet is split into at full span */
  strips: number;
  /** Twist across the page height, staggering row turn times by this fraction */
  twist: number;
  /** Upward screen shift per unit of sheet height, for the orthographic tilt */
  kz: number;
  /** Multiplier on the top-edge lift relative to the bottom edge */
  topLift: number;
  /** Perspective growth of strip height per unit of sheet height */
  kp: number;
  /** Directional light and the shading response derived from it */
  light: {
    /** X component of the light direction, before normalization */
    x: number;
    /** Y component of the light direction, before normalization */
    y: number;
    /** Z component of the light direction, before normalization */
    z: number;
    /** Ambient brightness floor of the flat page normalized against */
    ambient: number;
    /** Diffuse response weight against face normals */
    diffuse: number;
    /** Specular highlight strength */
    spec: number;
    /** Specular exponent */
    shininess: number;
  };
  /** Gaussian sheen bands painted along each face of the leaf */
  sheen: {
    /** Arc angle at the centre of the front face's sheen band, in radians */
    frontCenter: number;
    /** Gaussian width of the front face's sheen band */
    frontWidth: number;
    /** Peak sheen strength on the front face */
    frontStrength: number;
    /** Arc angle at the centre of the back face's sheen band, in radians */
    backCenter: number;
    /** Gaussian width of the back face's sheen band */
    backWidth: number;
    /** Peak sheen strength on the back face */
    backStrength: number;
  };
  /** Cast and contact shadow settings */
  shadow: {
    /** Fraction of the turn over which the shadow fades in at the start */
    minFade: number;
    /** Fraction of the remaining turn over which the shadow fades out at the end */
    endFade: number;
    /** Shadow fill passes, from tightest to widest */
    passes: {
      /** Blur radius of the pass, in pixels */
      blur: number;
      /** Shadow offset multiplier along the light direction */
      factor: number;
      /** Fill opacity of the pass */
      alpha: number;
    }[];
  };
  /** Bright line drawn along the leaf's leading edge */
  rim: {
    /** Stroke width of the rim line, in pixels */
    width: number;
    /** Opacity of the rim highlight */
    alpha: number;
  };
  /** Extra strip width, in pixels, overlapping neighbours to cover seams */
  overlap: number;
}

/** Default geometry and shading parameters for canvas page curls. */
export const CURL_TUNING: CurlTuning = {
  phi: 1.15,
  strips: 320,
  twist: 0.18,
  // Orthographic view from slightly above: every sheet point at height z
  // shifts upward by kz * z, while top and bottom edges stay parallel.
  kz: 0.045,
  topLift: 1,
  kp: 0,
  light: {
    x: -0.45,
    y: -0.2,
    z: 0.87,
    ambient: 0.5,
    diffuse: 0.5,
    spec: 0.16,
    shininess: 20,
  },
  sheen: {
    frontCenter: 1.05,
    frontWidth: 0.34,
    frontStrength: 0.08,
    backCenter: 2.23,
    backWidth: 0.52,
    backStrength: 0.2,
  },
  shadow: {
    minFade: 0.38,
    endFade: 0.34,
    passes: [
      { blur: 9, factor: 0.32, alpha: 0.2 },
      { blur: 32, factor: 0.5, alpha: 0.17 },
    ],
  },
  rim: {
    width: 1.5,
    alpha: 0.38,
  },
  overlap: 0.5,
};

interface CurlGeom {
  hingeFrom: number;
  hingeTo: number;
  pageTopFrom: number;
  pageTopTo: number;
  WFrom: number;
  WTo: number;
  HFrom: number;
  HTo: number;
  dir: 1 | -1;
}

interface CurlFrame {
  hinge: number;
  W: number;
  H: number;
  pageTop: number;
}

/** Interpolates the leaf between the old and new page boxes over the turn. */
function frameAt(geom: CurlGeom, t: number): CurlFrame {
  const k = clamp(t, 0, 1);
  return {
    hinge: lerp(geom.hingeFrom, geom.hingeTo, k),
    W: lerp(geom.WFrom, geom.WTo, k),
    H: lerp(geom.HFrom, geom.HTo, k),
    pageTop: lerp(geom.pageTopFrom, geom.pageTopTo, k),
  };
}

interface Strip {
  xa: number;
  xb: number;
  za: number;
  destY: number;
  destH: number;
  sa: number;
  sb: number;
  ov: number;
}

const PI = Math.PI;
const HALF_PI = PI / 2;

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

const smoothStep = (value: number): number => {
  const x = clamp(value, 0, 1);
  return x * x * (3 - 2 * x);
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function normalize3(x: number, y: number, z: number): Point3 {
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
}

interface Point3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Computes the curl shape parameters at a normalized position.
 *
 * @param t - Normalized turn progress from 0 to 1
 * @param tuning - Curl shape tuning; defaults to the standard tuning
 * @returns The hinge rotation, curl wrap angle and final arc angle
 */
export function shapeAt(
  t: number,
  tuning: CurlTuning = CURL_TUNING
): {
  /** Hinge rotation angle in radians */
  alpha: number;
  /** Curl wrap angle in radians */
  phi: number;
  /** Final arc angle, `alpha + phi`, in radians */
  thetaMax: number;
} {
  const tt = clamp(t, 0, 1);
  const alpha = PI * tt;
  let phi = tuning.phi * Math.sin(PI * tt);
  phi = Math.min(phi, Math.max(0, PI - alpha));
  return { alpha, phi, thetaMax: alpha + phi };
}

/**
 * Maps a sheet coordinate to local 3D space for a curl shape.
 *
 * @param u - Position along the leaf from the hinge, from 0 to 1
 * @param alpha - Hinge rotation angle in radians
 * @param phi - Curl wrap angle in radians
 * @param width - Leaf width in CSS pixels
 * @returns The horizontal offset, height above the page plane and tangent angle
 */
export function localAt(
  u: number,
  alpha: number,
  phi: number,
  width: number
): {
  /** Horizontal offset from the hinge, in CSS pixels */
  lx: number;
  /** Height above the page plane, in CSS pixels */
  z: number;
  /** Tangent angle of the sheet at this point, in radians */
  theta: number;
} {
  const theta = alpha + phi * u;
  if (phi < 1e-6) {
    return {
      lx: width * u * Math.cos(alpha),
      z: width * u * Math.sin(alpha),
      theta,
    };
  }
  return {
    lx: (width / phi) * (Math.sin(theta) - Math.sin(alpha)),
    z: (width / phi) * (Math.cos(alpha) - Math.cos(theta)),
    theta,
  };
}

interface ShadowScene {
  geom: CurlGeom;
  pageSpan: CurlBox;
  clipRects: CurlBox[];
  tuning: CurlTuning;
  supportsBlur: boolean;
  scale: number;
}

/** Paints the leaf's cast shadow and landing contact shadow onto a page area. */
function paintCurlShadow(
  ctx: CanvasRenderingContext2D,
  scene: ShadowScene,
  t: number,
  alpha: number,
  phi: number,
  hinge: number
): void {
  const { geom, pageSpan, clipRects, tuning, supportsBlur, scale } = scene;
  const { shadow } = tuning;
  const { dir } = geom;
  const { W, H, pageTop } = frameAt(geom, t);
  const light = normalize3(tuning.light.x, tuning.light.y, tuning.light.z);
  const sxUnit = -light.x / Math.max(0.2, light.z);
  const syUnit = -light.y / Math.max(0.2, light.z);
  const arc: { x: number; z: number }[] = [];
  const arcSteps = 28;
  for (let i = 0; i <= arcSteps; i++) {
    const u = i / arcSteps;
    const p = localAt(u, alpha, phi, W);
    arc.push({ x: hinge + dir * p.lx, z: p.z });
  }
  let zMax = 0;
  for (const point of arc) if (point.z > zMax) zMax = point.z;
  const liftFade = smoothStep(zMax / (0.12 * W));
  const startFade = smoothStep(t / shadow.minFade);
  const endFade = smoothStep((1 - t) / shadow.endFade);
  const fade = startFade * liftFade * endFade;
  ctx.save();
  ctx.beginPath();
  const clips = clipRects.length ? clipRects : [pageSpan];
  for (const rect of clips) {
    ctx.rect(rect.x * scale, rect.y * scale, rect.w * scale, rect.h * scale);
  }
  ctx.clip();
  if (fade > 0.002) {
    for (const pass of shadow.passes) {
      const sx = sxUnit * pass.factor;
      const sy = syUnit * pass.factor;
      if (supportsBlur) ctx.filter = `blur(${pass.blur * scale}px)`;
      ctx.fillStyle = `rgba(0,0,0,${(pass.alpha * fade).toFixed(4)})`;
      ctx.beginPath();
      const first = arc[0];
      ctx.moveTo(
        (first.x + sx * first.z) * scale,
        (pageTop + sy * first.z) * scale
      );
      for (let i = 1; i <= arcSteps; i++) {
        const p = arc[i];
        ctx.lineTo((p.x + sx * p.z) * scale, (pageTop + sy * p.z) * scale);
      }
      for (let i = arcSteps; i >= 0; i--) {
        const p = arc[i];
        ctx.lineTo((p.x + sx * p.z) * scale, (pageTop + H + sy * p.z) * scale);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  if (supportsBlur) ctx.filter = "none";
  if (t > 0.5) {
    const pFree = localAt(1, alpha, phi, W);
    const xFree = hinge + dir * pFree.lx;
    const closeness = smoothStep(1 - pFree.z / 320);
    const fadeEnd = smoothStep((1 - t) / 0.26);
    const aoAlpha = 0.32 * closeness * fadeEnd;
    if (aoAlpha > 0.002) {
      const bandW = 46;
      const farX = clamp(
        xFree + dir * bandW,
        pageSpan.x,
        pageSpan.x + pageSpan.w
      );
      const grad = ctx.createLinearGradient(farX * scale, 0, xFree * scale, 0);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(0.55, `rgba(0,0,0,${(aoAlpha * 0.45).toFixed(4)})`);
      grad.addColorStop(1, `rgba(0,0,0,${aoAlpha.toFixed(4)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(
        Math.min(farX, xFree) * scale,
        pageTop * scale,
        bandW * scale,
        H * scale
      );
    }
  }
  ctx.restore();
}

/** Whether this 2D context understands `filter: blur()` */
function canvasSupportsBlur(ctx: CanvasRenderingContext2D): boolean {
  if (!("filter" in ctx)) return false;
  try {
    ctx.filter = "blur(1px)";
    const supported = ctx.filter === "blur(1px)";
    ctx.filter = "none";
    return supported;
  } catch {
    return false;
  }
}

class CurlCanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly headroom: number;
  private readonly scaleX: number;
  private readonly scaleY: number;
  private readonly pageSpan: CurlBox;
  private readonly geom: CurlGeom;
  private readonly frontTexture: HTMLCanvasElement;
  private readonly backTexture: HTMLCanvasElement;
  private readonly clipRects: CurlBox[];
  private readonly tuning: CurlTuning;
  private readonly halfTurn: boolean;
  private readonly supportsBlur: boolean;
  private readonly lightDir: Point3;
  private readonly halfDir: Point3;

  constructor(params: {
    ctx: CanvasRenderingContext2D;
    headroom: number;
    scaleX: number;
    scaleY: number;
    pageSpan: CurlBox;
    geom: CurlGeom;
    frontTexture: HTMLCanvasElement;
    backTexture: HTMLCanvasElement;
    clipRects: CurlBox[];
    tuning: CurlTuning;
    halfTurn?: boolean;
  }) {
    this.ctx = params.ctx;
    this.headroom = params.headroom;
    this.scaleX = params.scaleX;
    this.scaleY = params.scaleY;
    this.pageSpan = params.pageSpan;
    this.geom = params.geom;
    this.frontTexture = params.frontTexture;
    this.backTexture = params.backTexture;
    this.clipRects = params.clipRects;
    this.tuning = params.tuning;
    this.halfTurn = params.halfTurn === true;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = "high";
    this.supportsBlur = canvasSupportsBlur(this.ctx);
    const light = this.tuning.light;
    this.lightDir = normalize3(light.x, light.y, light.z);
    this.halfDir = normalize3(light.x, light.y, light.z + 1);
  }

  private toneAt(face: "front" | "back", theta: number): number {
    const light = this.tuning.light;
    const l = this.lightDir;
    const nx = face === "front" ? -Math.sin(theta) : Math.sin(theta);
    const nz = face === "front" ? Math.cos(theta) : -Math.cos(theta);
    const ndl = Math.max(0, nx * l.x + nz * l.z);
    const flat = Math.max(0, l.z);
    const lit =
      (light.ambient + light.diffuse * ndl) /
      (light.ambient + light.diffuse * flat);
    const half = this.halfDir;
    const ndh = Math.max(0, nx * half.x + nz * half.z);
    const spec = ndh ** light.shininess * light.spec;
    const specFlat = Math.max(0, half.z) ** light.shininess * light.spec;
    const sinWindow = Math.max(0, Math.sin(theta)) ** 0.6;
    const sheenConfig = this.tuning.sheen;
    const front = face === "front";
    const center = front ? sheenConfig.frontCenter : sheenConfig.backCenter;
    const width = front ? sheenConfig.frontWidth : sheenConfig.backWidth;
    const strength = front
      ? sheenConfig.frontStrength
      : sheenConfig.backStrength;
    const d = (theta - center) / width;
    const sheen = strength * Math.exp(-0.5 * d * d) * sinWindow;
    return (lit - 1) * 0.95 + (spec - specFlat) * 0.85 + sheen;
  }

  private toneStyle(net: number): string {
    const alpha = Math.min(1, Math.abs(net));
    return net >= 0
      ? `rgba(255,255,255,${alpha.toFixed(4)})`
      : `rgba(0,0,0,${alpha.toFixed(4)})`;
  }

  private makeStrips(
    uStart: number,
    uEnd: number,
    face: "front" | "back",
    alpha: number,
    phi: number,
    frame: CurlFrame
  ): Strip[] {
    const { strips: count, overlap, kz, kp } = this.tuning;
    const { W, H, pageTop, hinge } = frame;
    const { dir } = this.geom;
    const list: Strip[] = [];
    const srcOf = (u: number): number =>
      face === "front" ? (dir === 1 ? u : 1 - u) : dir === 1 ? 1 - u : u;
    const n = Math.max(2, Math.round(count * Math.abs(uEnd - uStart)));
    for (let i = 0; i < n; i++) {
      const u0 = lerp(uStart, uEnd, i / n);
      const u1 = lerp(uStart, uEnd, (i + 1) / n);
      const a = localAt(u0, alpha, phi, W);
      const b = localAt(u1, alpha, phi, W);
      let xa = hinge + dir * a.lx;
      let xb = hinge + dir * b.lx;
      let za = a.z;
      let sa = srcOf(u0);
      let sb = srcOf(u1);
      if (xa > xb) {
        [xa, xb] = [xb, xa];
        [za] = [b.z];
        [sa, sb] = [sb, sa];
      }
      if (xb - xa < 1e-4) continue;
      const shiftTop = kz * this.tuning.topLift * za;
      const shiftBot = kz * za;
      const scale = 1 + kp * za;
      const destY = pageTop - shiftTop;
      const destH = H * scale - (shiftBot - shiftTop);
      list.push({
        xa,
        xb,
        za,
        destY,
        destH,
        sa,
        sb,
        ov: 0,
      });
    }
    list.sort((a, b) => a.xa - b.xa);
    for (let i = 0; i < list.length; i++) {
      const strip = list[i];
      strip.ov = i < list.length - 1 ? overlap : 0;
    }
    return list;
  }

  private drawStrips(strips: Strip[], tex: HTMLCanvasElement): void {
    const ctx = this.ctx;
    const texW = tex.width;
    const texH = tex.height;
    for (const strip of strips) {
      const sx = strip.sa * texW;
      const sw = Math.max(0.001, (strip.sb - strip.sa) * texW);
      const dw = Math.max(0.001, strip.xb - strip.xa);
      let drawSw = sw;
      let drawDw = dw;
      if (strip.ov > 0) {
        const extraRequested = (strip.ov / dw) * sw;
        const extra = Math.min(extraRequested, Math.max(0, texW - sx - sw));
        drawSw = sw + extra;
        drawDw = dw + (extra / sw) * dw;
      }
      ctx.drawImage(
        tex,
        sx,
        0,
        drawSw,
        texH,
        strip.xa,
        strip.destY,
        drawDw,
        strip.destH
      );
    }
  }

  private branchShade(
    strips: Strip[],
    face: "front" | "back",
    alpha: number,
    phi: number,
    frame: CurlFrame,
    uStart: number,
    uEnd: number
  ): void {
    if (!strips.length) return;
    const ctx = this.ctx;
    const { W, hinge } = frame;
    const { dir } = this.geom;
    const xL = strips[0].xa;
    const xR = strips[strips.length - 1].xb;
    if (xR - xL < 0.5) return;
    const samples: { x: number; net: number }[] = [];
    const sampleCount = 72;
    for (let i = 0; i <= sampleCount; i++) {
      const u = lerp(uStart, uEnd, i / sampleCount);
      const p = localAt(u, alpha, phi, W);
      samples.push({ x: hinge + dir * p.lx, net: this.toneAt(face, p.theta) });
    }
    samples.sort((a, b) => a.x - b.x);
    const grad = ctx.createLinearGradient(xL, 0, xR, 0);
    grad.addColorStop(0, this.toneStyle(samples[0].net));
    for (let i = 1; i < samples.length - 1; i++) {
      const offset = clamp((samples[i].x - xL) / (xR - xL), 0, 1);
      grad.addColorStop(offset, this.toneStyle(samples[i].net));
    }
    grad.addColorStop(1, this.toneStyle(samples[samples.length - 1].net));

    const first = strips[0];
    const last = strips[strips.length - 1];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(first.xa, first.destY);
    for (let i = 1; i < strips.length; i++) {
      ctx.lineTo(strips[i].xa, strips[i].destY);
    }
    ctx.lineTo(last.xb, last.destY);
    ctx.lineTo(last.xb, last.destY + last.destH);
    for (let i = strips.length - 1; i >= 0; i--) {
      const strip = strips[i];
      ctx.lineTo(strip.xb, strip.destY + strip.destH);
      ctx.lineTo(strip.xa, strip.destY + strip.destH);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  private drawRim(
    t: number,
    alpha: number,
    phi: number,
    frame: CurlFrame
  ): void {
    const ctx = this.ctx;
    const { rim } = this.tuning;
    const { W, H, pageTop, hinge } = frame;
    const { dir } = this.geom;
    const p = localAt(1, alpha, phi, W);
    const x = hinge + dir * p.lx;
    const shiftTop = this.tuning.kz * this.tuning.topLift * p.z;
    const shiftBot = this.tuning.kz * p.z;
    const destY = pageTop - shiftTop;
    const destH = H - (shiftBot - shiftTop);
    const fade = clamp(Math.sin(PI * clamp(t, 0, 1)) * 4, 0, 1);
    if (fade <= 0.001) return;
    ctx.save();
    const grad = ctx.createLinearGradient(0, destY, 0, destY + destH);
    grad.addColorStop(
      0,
      `rgba(255,255,255,${(rim.alpha * fade * 0.7).toFixed(4)})`
    );
    grad.addColorStop(
      0.45,
      `rgba(255,255,255,${(rim.alpha * fade).toFixed(4)})`
    );
    grad.addColorStop(
      1,
      `rgba(255,255,255,${(rim.alpha * fade * 0.75).toFixed(4)})`
    );
    ctx.strokeStyle = grad;
    ctx.lineWidth = rim.width;
    ctx.beginPath();
    ctx.moveTo(x, destY);
    ctx.lineTo(x, destY + destH);
    ctx.stroke();
    const pInner = localAt(1 - 0.02, alpha, phi, W);
    const inward = dir * (pInner.lx - p.lx) < 0 ? -1 : 1;
    const inner = x + inward * 1.6;
    ctx.strokeStyle = `rgba(0,0,0,${(0.16 * fade).toFixed(4)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(inner, destY + 4);
    ctx.lineTo(inner, destY + destH - 4);
    ctx.stroke();
    ctx.restore();
  }

  public render(progress: number): void {
    const t = clamp(progress, 0, 1);
    const ctx = this.ctx;
    const { geom } = this;
    const frame = frameAt(geom, t);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);
    ctx.translate(0, this.headroom);

    // Resting pages are real DOM; the canvas carries only the moving leaf
    // and its shadows.
    if (t <= 0 || t >= 1) {
      ctx.restore();
      return;
    }

    const { alpha, phi, thetaMax } = shapeAt(
      this.halfTurn ? t * 0.5 : t,
      this.tuning
    );
    const { hinge } = frame;
    const hasFront = alpha < HALF_PI - 1e-9;
    const hasBack = thetaMax > HALF_PI + 1e-9;
    const u90 =
      phi > 1e-6
        ? clamp((HALF_PI - alpha) / phi, 0, 1)
        : alpha < HALF_PI
          ? 1
          : 0;

    paintCurlShadow(
      ctx,
      {
        geom,
        pageSpan: this.pageSpan,
        clipRects: this.clipRects,
        tuning: this.tuning,
        supportsBlur: this.supportsBlur,
        scale: 1,
      },
      t,
      alpha,
      phi,
      hinge
    );
    const branches: {
      face: "front" | "back";
      uStart: number;
      uEnd: number;
    }[] = [];
    if (hasFront && u90 > 1e-6) {
      branches.push({ face: "front", uStart: 0, uEnd: u90 });
    }
    if (hasBack && u90 < 1 - 1e-6) {
      branches.push({ face: "back", uStart: u90, uEnd: 1 });
    }

    for (const branch of branches) {
      const strips = this.makeStrips(
        branch.uStart,
        branch.uEnd,
        branch.face,
        alpha,
        phi,
        frame
      );
      const texture =
        branch.face === "front" ? this.frontTexture : this.backTexture;
      this.drawStrips(strips, texture);
      if (strips.length) {
        this.branchShade(
          strips,
          branch.face,
          alpha,
          phi,
          frame,
          branch.uStart,
          branch.uEnd
        );
      }
    }
    this.drawRim(t, alpha, phi, frame);
    ctx.restore();
  }
}

const MESH_VERTEX_SHADER = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aUvFront;
attribute vec2 aUvBack;
uniform vec2 uResolution;
uniform float uMaxZ;
varying vec3 vNormal;
varying vec2 vUvFront;
varying vec2 vUvBack;
void main() {
  vec2 screen = vec2(
    aPos.x / uResolution.x * 2.0 - 1.0,
    1.0 - aPos.y / uResolution.y * 2.0
  );
  float depth = 1.0 - 2.0 * clamp(aPos.z / uMaxZ, 0.0, 1.0);
  gl_Position = vec4(screen, depth, 1.0);
  vNormal = aNormal;
  vUvFront = aUvFront;
  vUvBack = aUvBack;
}
`;

const MESH_FRAGMENT_SHADER = `
precision mediump float;
varying vec3 vNormal;
varying vec2 vUvFront;
varying vec2 vUvBack;
uniform sampler2D uFront;
uniform sampler2D uBack;
uniform vec3 uLight;
uniform float uAmbient;
uniform float uDiffuse;
uniform float uSpec;
uniform float uShininess;
void main() {
  vec3 n = normalize(vNormal);
  float front = step(0.0, n.z);
  vec3 nn = front > 0.5 ? n : -n;
  vec3 L = normalize(uLight);
  float ndl = max(dot(nn, L), 0.0);
  float flatNdL = max(L.z, 0.0);
  float lit = (uAmbient + uDiffuse * ndl) / (uAmbient + uDiffuse * flatNdL);
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(nn, H), 0.0), uShininess) * uSpec;
  float specFlat = pow(max(H.z, 0.0), uShininess) * uSpec;
  float sheen = pow(1.0 - abs(n.z), 3.0) * 0.07;
  float net = (lit - 1.0) * 0.95 + (spec - specFlat) * 0.85 + sheen;
  vec4 base = mix(
    texture2D(uBack, vUvBack),
    texture2D(uFront, vUvFront),
    front
  );
  if (base.a < 0.01) discard;
  vec3 color = net >= 0.0
    ? mix(base.rgb, vec3(1.0), min(1.0, net))
    : mix(base.rgb, vec3(0.0), min(1.0, -net));
  gl_FragColor = vec4(color, base.a);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createCurlProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, MESH_VERTEX_SHADER);
  if (!vertex) return null;
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, MESH_FRAGMENT_SHADER);
  if (!fragment) {
    gl.deleteShader(vertex);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function initCurlTexture(
  gl: WebGLRenderingContext,
  texture: WebGLTexture
): void {
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
}

/**
 * Analytical paper mesh: rows across the page height can lead or lag the
 * hinge angle, bending the sheet into a twisted surface instead of a uniform
 * cylinder. Triangles carry front and back texture coordinates; the fragment
 * shader picks the side facing the viewer and shades the interpolated normal.
 *
 * One context, shader pair and buffer set is kept for the life of the page and
 * reused across turns; each turn only swaps textures and geometry.
 */
class MeshCurlRenderer {
  public readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGLRenderingContext;
  private readonly program: WebGLProgram;
  private readonly frontTexture: WebGLTexture;
  private readonly backTexture: WebGLTexture;
  private readonly vertexBuffer: WebGLBuffer;
  private readonly indexBuffer: WebGLBuffer;
  private readonly vertexData: Float32Array;
  private readonly indexCount: number;
  private readonly cols = 36;
  private readonly rows = 28;
  private readonly posX: Float32Array;
  private readonly posY: Float32Array;
  private readonly posZ: Float32Array;
  private readonly aPos: number;
  private readonly aNormal: number;
  private readonly aUvFront: number;
  private readonly aUvBack: number;
  private readonly uResolution: WebGLUniformLocation | null;
  private readonly uMaxZ: WebGLUniformLocation | null;
  private readonly uFront: WebGLUniformLocation | null;
  private readonly uBack: WebGLUniformLocation | null;
  private readonly uLight: WebGLUniformLocation | null;
  private readonly uAmbient: WebGLUniformLocation | null;
  private readonly uDiffuse: WebGLUniformLocation | null;
  private readonly uSpec: WebGLUniformLocation | null;
  private readonly uShininess: WebGLUniformLocation | null;
  private geom: CurlGeom | null = null;
  private tuning: CurlTuning = CURL_TUNING;
  private lightDir: Point3 = normalize3(
    CURL_TUNING.light.x,
    CURL_TUNING.light.y,
    CURL_TUNING.light.z
  );
  private headroom = 0;
  private width = 0;
  private height = 0;
  private halfTurn = false;
  private backSharesFront = false;
  private static shared: MeshCurlRenderer | null = null;
  private static unavailable = false;

  private constructor(canvas: HTMLCanvasElement, gl: WebGLRenderingContext) {
    const program = createCurlProgram(gl);
    if (!program) throw new Error("mesh shader failed");
    const frontTexture = gl.createTexture();
    const backTexture = gl.createTexture();
    const vertexBuffer = gl.createBuffer();
    const indexBuffer = gl.createBuffer();
    if (!frontTexture || !backTexture || !vertexBuffer || !indexBuffer) {
      if (frontTexture) gl.deleteTexture(frontTexture);
      if (backTexture) gl.deleteTexture(backTexture);
      if (vertexBuffer) gl.deleteBuffer(vertexBuffer);
      if (indexBuffer) gl.deleteBuffer(indexBuffer);
      gl.deleteProgram(program);
      throw new Error("mesh buffers failed");
    }
    this.canvas = canvas;
    this.gl = gl;
    this.program = program;
    this.frontTexture = frontTexture;
    this.backTexture = backTexture;
    this.vertexBuffer = vertexBuffer;
    this.indexBuffer = indexBuffer;
    initCurlTexture(gl, frontTexture);
    initCurlTexture(gl, backTexture);
    const vertices = (this.cols + 1) * (this.rows + 1);
    this.posX = new Float32Array(vertices);
    this.posY = new Float32Array(vertices);
    this.posZ = new Float32Array(vertices);
    this.vertexData = new Float32Array(vertices * 10);
    const indices: number[] = [];
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        const a = j * (this.cols + 1) + i;
        const b = a + 1;
        const c = a + (this.cols + 1);
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    this.indexCount = indices.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(indices),
      gl.STATIC_DRAW
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertexData.byteLength, gl.DYNAMIC_DRAW);
    this.aPos = gl.getAttribLocation(program, "aPos");
    this.aNormal = gl.getAttribLocation(program, "aNormal");
    this.aUvFront = gl.getAttribLocation(program, "aUvFront");
    this.aUvBack = gl.getAttribLocation(program, "aUvBack");
    this.uResolution = gl.getUniformLocation(program, "uResolution");
    this.uMaxZ = gl.getUniformLocation(program, "uMaxZ");
    this.uFront = gl.getUniformLocation(program, "uFront");
    this.uBack = gl.getUniformLocation(program, "uBack");
    this.uLight = gl.getUniformLocation(program, "uLight");
    this.uAmbient = gl.getUniformLocation(program, "uAmbient");
    this.uDiffuse = gl.getUniformLocation(program, "uDiffuse");
    this.uSpec = gl.getUniformLocation(program, "uSpec");
    this.uShininess = gl.getUniformLocation(program, "uShininess");
  }

  public static acquire(): MeshCurlRenderer | null {
    if (MeshCurlRenderer.unavailable) return null;
    if (MeshCurlRenderer.shared) {
      if (!MeshCurlRenderer.shared.gl.isContextLost()) {
        return MeshCurlRenderer.shared;
      }
      MeshCurlRenderer.shared = null;
    }
    const canvas = document.createElement("canvas");
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl", {
        alpha: true,
        premultipliedAlpha: false,
        antialias: true,
      }) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl) {
      MeshCurlRenderer.unavailable = true;
      return null;
    }
    try {
      const renderer = new MeshCurlRenderer(canvas, gl);
      canvas.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        if (MeshCurlRenderer.shared === renderer) {
          MeshCurlRenderer.shared = null;
        }
      });
      MeshCurlRenderer.shared = renderer;
      return renderer;
    } catch {
      MeshCurlRenderer.unavailable = true;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return null;
    }
  }

  public configure(params: {
    geom: CurlGeom;
    width: number;
    height: number;
    headroom: number;
    tuning: CurlTuning;
    halfTurn: boolean;
  }): void {
    this.geom = params.geom;
    this.width = params.width;
    this.height = params.height;
    this.headroom = params.headroom;
    this.tuning = params.tuning;
    this.halfTurn = params.halfTurn;
    const light = params.tuning.light;
    this.lightDir = normalize3(light.x, light.y, light.z);
  }

  public resize(pixelWidth: number, pixelHeight: number): void {
    const width = Math.max(1, Math.round(pixelWidth));
    const height = Math.max(1, Math.round(pixelHeight));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  public setPageTextures(
    front: HTMLCanvasElement,
    back: HTMLCanvasElement | null
  ): void {
    const gl = this.gl;
    const upload = (texture: WebGLTexture, source: HTMLCanvasElement): void => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source
      );
    };
    upload(this.frontTexture, front);
    this.backSharesFront = !back || back === front;
    if (!this.backSharesFront && back) upload(this.backTexture, back);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  public render(progress: number): boolean {
    const gl = this.gl;
    if (gl.isContextLost()) return false;
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const t = clamp(progress, 0, 1);
    if (t > 0 && t < 1 && this.geom) this.drawMesh(t);
    return true;
  }

  private drawMesh(t: number): void {
    const gl = this.gl;
    const geom = this.geom;
    if (!geom) return;
    const { dir } = geom;
    const { W, H, pageTop, hinge } = frameAt(geom, t);
    const cols = this.cols;
    const rows = this.rows;
    const posX = this.posX;
    const posY = this.posY;
    const posZ = this.posZ;
    const env = Math.sin(PI * t);
    const baseT = this.halfTurn ? t * 0.5 : t;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const tv = clamp(baseT + this.tuning.twist * (0.5 - v) * env, 0, 1);
      const { alpha, phi } = shapeAt(tv, this.tuning);
      const sinAlpha = Math.sin(alpha);
      const cosAlpha = Math.cos(alpha);
      const curved = phi >= 1e-6;
      const radius = curved ? W / phi : 0;
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const theta = alpha + phi * u;
        const lx = curved
          ? radius * (Math.sin(theta) - sinAlpha)
          : W * u * cosAlpha;
        const z = curved
          ? radius * (cosAlpha - Math.cos(theta))
          : W * u * sinAlpha;
        const index = j * (cols + 1) + i;
        posX[index] = dir * lx;
        posY[index] = v * H;
        posZ[index] = z;
      }
    }

    const data = this.vertexData;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const up = j > 0 ? j - 1 : j;
      const down = j < rows ? j + 1 : j;
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const index = j * (cols + 1) + i;
        const rowOffset = j * (cols + 1);
        const left = i > 0 ? i - 1 : i;
        const right = i < cols ? i + 1 : i;
        const ux = posX[rowOffset + right] - posX[rowOffset + left];
        const uy = posY[rowOffset + right] - posY[rowOffset + left];
        const uz = posZ[rowOffset + right] - posZ[rowOffset + left];
        const downOffset = down * (cols + 1);
        const upOffset = up * (cols + 1);
        const vx = posX[downOffset + i] - posX[upOffset + i];
        const vy = posY[downOffset + i] - posY[upOffset + i];
        const vz = posZ[downOffset + i] - posZ[upOffset + i];
        let nx = (uy * vz - uz * vy) * dir;
        let ny = (uz * vx - ux * vz) * dir;
        let nz = (ux * vy - uy * vx) * dir;
        const length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= length;
        ny /= length;
        nz /= length;
        if (!Number.isFinite(nx) || (nx === 0 && ny === 0 && nz === 0)) {
          nx = 0;
          ny = 0;
          nz = 1;
        }
        const screenX = hinge + posX[index];
        const screenY =
          this.headroom + pageTop + posY[index] - this.tuning.kz * posZ[index];
        const frontU = dir === 1 ? u : 1 - u;
        const backU = dir === 1 ? 1 - u : u;
        const texV = 1 - v;
        const offset = index * 10;
        data[offset] = screenX;
        data[offset + 1] = screenY;
        data[offset + 2] = posZ[index];
        data[offset + 3] = nx;
        data[offset + 4] = ny;
        data[offset + 5] = nz;
        data[offset + 6] = frontU;
        data[offset + 7] = texV;
        data[offset + 8] = backU;
        data[offset + 9] = texV;
      }
    }

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL call, not a React hook
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    const stride = 10 * 4;
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(this.aNormal);
    gl.vertexAttribPointer(this.aNormal, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(this.aUvFront);
    gl.vertexAttribPointer(this.aUvFront, 2, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(this.aUvBack);
    gl.vertexAttribPointer(this.aUvBack, 2, gl.FLOAT, false, stride, 32);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.frontTexture);
    gl.uniform1i(this.uFront, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(
      gl.TEXTURE_2D,
      this.backSharesFront ? this.frontTexture : this.backTexture
    );
    gl.uniform1i(this.uBack, 1);
    gl.uniform2f(this.uResolution, this.width, this.height + this.headroom);
    gl.uniform1f(this.uMaxZ, Math.max(geom.WFrom, geom.WTo) * 1.5);
    const light = this.lightDir;
    gl.uniform3f(this.uLight, light.x, light.y, light.z);
    gl.uniform1f(this.uAmbient, this.tuning.light.ambient);
    gl.uniform1f(this.uDiffuse, this.tuning.light.diffuse);
    gl.uniform1f(this.uSpec, this.tuning.light.spec);
    gl.uniform1f(this.uShininess, this.tuning.light.shininess);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
  }
}

function pageImage(
  page: HTMLElement,
  resolve?: (url: string) => HTMLImageElement | null
): HTMLImageElement | null {
  const img = page.querySelector("img");
  if (!img) return null;
  const url = img.getAttribute("src") || img.src;
  const chosen = (url && resolve?.(url)) || img;
  if (chosen.complete === false) return null;
  if (!chosen.naturalWidth || !chosen.naturalHeight) return null;
  return chosen;
}

/**
 * The rectangle an image paints in inside a page box, contain-fitted and
 * snapped to whole pixels relative to the host origin so the DOM clone and
 * its texture line up.
 */
function imageBoxRect(
  img: HTMLImageElement,
  box: CurlBox,
  originX: number,
  originY: number
): CurlBox {
  const scale = Math.min(box.w / img.naturalWidth, box.h / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const dx = (box.w - drawW) / 2;
  const dy = (box.h - drawH) / 2;
  const snapX = (value: number): number =>
    Math.round(originX + box.x + value) - originX - box.x;
  const snapY = (value: number): number =>
    Math.round(originY + box.y + value) - originY - box.y;
  const left = snapX(dx);
  const top = snapY(dy);
  const right = snapX(dx + drawW);
  const bottom = snapY(dy + drawH);
  return {
    x: box.x + left,
    y: box.y + top,
    w: Math.max(1, right - left),
    h: Math.max(1, bottom - top),
  };
}

function clonePageForBox(page: HTMLElement, box: CurlBox): HTMLElement {
  const clone = page.cloneNode(true) as HTMLElement;
  Object.assign(clone.style, {
    position: "absolute",
    left: `${box.x}px`,
    top: `${box.y}px`,
    width: `${box.w}px`,
    height: `${box.h}px`,
    maxWidth: "none",
    flex: "none",
    margin: "0",
    pointerEvents: "none",
  });
  for (const image of clone.querySelectorAll("img")) {
    image.decoding = "sync";
    image.loading = "eager";
    image.draggable = false;
  }
  return clone;
}

let cachedFrontTexture: HTMLCanvasElement | null = null;
let cachedBackTexture: HTMLCanvasElement | null = null;
let activeCurls = 0;

function createRoleTexture(
  img: HTMLImageElement,
  box: CurlBox,
  dpr: number,
  originX: number,
  originY: number,
  reuse?: HTMLCanvasElement | null
): HTMLCanvasElement | null {
  const width = Math.max(1, Math.round(box.w * dpr));
  const height = Math.max(1, Math.round(box.h * dpr));
  const texture = reuse ?? document.createElement("canvas");
  if (texture.width !== width) texture.width = width;
  if (texture.height !== height) texture.height = height;
  const ctx = texture.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const rect = imageBoxRect(img, box, originX, originY);
  ctx.drawImage(
    img,
    (rect.x - box.x) * dpr,
    (rect.y - box.y) * dpr,
    rect.w * dpr,
    rect.h * dpr
  );
  return texture;
}

/** Page boxes together with the DOM elements they describe. */
export interface CurlPages {
  /** Page boxes, one per page */
  boxes: CurlBox[];
  /** Page elements, one per box */
  pages: HTMLElement[];
}

/** Input for one rasterized page-curl turn. */
export interface CanvasCurlInput {
  /** Element the overlay is positioned against */
  host: HTMLElement;
  /** The unclipped layer the overlay mounts on, so headroom clears the display */
  overlayHost: HTMLElement;
  /** Page container whose live transform the overlay follows */
  container: HTMLElement;
  /** Layout width of the picture area, in CSS pixels */
  width: number;
  /** Layout height of the picture area, in CSS pixels */
  height: number;
  /** CSS transform of the zoomed container, applied to the overlay */
  baseTransform: string;
  /** CSS transform origin matching the container's */
  transformOrigin: string;
  /**
   * A decoded copy of a page image, when preload already prepared one.
   *
   * @param url - Page image URL to resolve
   * @returns The decoded image copy, or null when none is prepared
   */
  resolveImage?: (url: string) => HTMLImageElement | null;
  /** Page boxes and elements before the turn */
  previous: CurlPages;
  /** Page boxes and elements after the turn */
  next: CurlPages;
  /** Whether the turning leaf starts on the right and sweeps left */
  leafFromRight: boolean;
  /** Base turn duration in milliseconds, scaled by page width */
  duration: number;
}

/** Handle to an in-progress canvas curl animation. */
export interface CanvasCurlHandle {
  /** Stops the animation and settles its finished promise. */
  cancel(): void;
  /** Resolves when the turn settles or is cancelled */
  finished: Promise<void>;
}

function topLiftHeadroom(width: number, tuning: CurlTuning): number {
  let maxZ = 0;
  for (let i = 0; i <= 120; i++) {
    const { alpha, phi } = shapeAt(i / 120, tuning);
    for (let j = 0; j <= 60; j++) {
      const point = localAt(j / 60, alpha, phi, width);
      if (point.z > maxZ) maxZ = point.z;
    }
  }
  return Math.max(8, Math.ceil(tuning.kz * tuning.topLift * maxZ) + 4);
}

/** The uniform scale factor of a CSS transform, or 1 when there is none. */
function transformScale(value: string): number {
  if (!value || value === "none" || typeof DOMMatrixReadOnly === "undefined") {
    return 1;
  }
  try {
    const matrix = new DOMMatrixReadOnly(value);
    const axisX = Math.hypot(matrix.a, matrix.b);
    const axisY = Math.hypot(matrix.c, matrix.d);
    if (axisX > 0 && axisY > 0 && Math.abs(axisX - axisY) < 1e-6) {
      return axisX;
    }
  } catch {
    return 1;
  }
  return 1;
}

/** The container's fractional layout size, undoing any active zoom transform. */
function containerLayoutSize(
  container: HTMLElement,
  width: number,
  height: number
): { width: number; height: number } {
  const rect = container.getBoundingClientRect();
  const scale = transformScale(window.getComputedStyle(container).transform);
  return {
    width: rect.width > 0 ? rect.width / scale : width,
    height: rect.height > 0 ? rect.height / scale : height,
  };
}

/** Maximum canvas backing-store pixels allowed for a curl frame. */
export const CURL_PIXEL_BUDGET = 16_000_000;

/**
 * The backing-store scale for a curl: device pixels times the overlay's zoom,
 * capped so the GL canvas and each role texture (2D source plus GL copy) fit
 * the pixel budget.
 *
 * @param canvasWidth - Canvas width in CSS pixels
 * @param canvasHeight - Canvas height in CSS pixels
 * @param textureBoxes - Page boxes whose textures count against the budget
 * @param devicePixelRatio - Device pixel ratio of the screen
 * @param zoomScale - Overlay zoom scale
 * @returns The backing-store scale, capped by the pixel budget
 */
export function curlDeviceScale(
  canvasWidth: number,
  canvasHeight: number,
  textureBoxes: CurlBox[],
  devicePixelRatio: number,
  zoomScale: number
): number {
  const positive = (value: number) =>
    Number.isFinite(value) && value > 0 ? value : 1;
  const target = Math.max(1, positive(devicePixelRatio) * positive(zoomScale));
  const canvasPixels = Math.max(1, canvasWidth * canvasHeight);
  const texturePixels =
    textureBoxes.reduce(
      (sum, box) => sum + Math.max(0, box.w) * Math.max(0, box.h),
      0
    ) * 2;
  const maxScale = Math.sqrt(
    CURL_PIXEL_BUDGET / (canvasPixels + texturePixels)
  );
  return Math.min(target, maxScale);
}

interface CurlView {
  overlay: HTMLDivElement;
  canvasStyle: Record<string, string>;
  layoutWidth: number;
  layoutHeight: number;
  viewX: number;
  viewTop: number;
  viewWidth: number;
  viewHeight: number;
  dpr: number;
  originX: number;
  originY: number;
}

/** Measures the union of the turn's page boxes and builds its overlay element. */
function createCurlView(params: {
  host: HTMLElement;
  overlayHost: HTMLElement;
  container: HTMLElement;
  width: number;
  height: number;
  baseTransform: string;
  transformOrigin: string;
  boxes: CurlBox[];
  textureBoxes: CurlBox[];
  headroom: number;
}): CurlView {
  const {
    host,
    overlayHost,
    container,
    width,
    height,
    baseTransform,
    transformOrigin,
    boxes,
    textureBoxes,
    headroom,
  } = params;
  const layout = containerLayoutSize(container, width, height);
  const viewX = Math.min(...boxes.map((box) => box.x));
  const viewRight = Math.max(...boxes.map((box) => box.x + box.w));
  const viewWidth = viewRight - viewX;
  const viewTop = Math.min(...boxes.map((box) => box.y));
  const viewBottom = Math.max(...boxes.map((box) => box.y + box.h));
  const viewHeight = viewBottom - viewTop;
  const dpr = curlDeviceScale(
    viewWidth,
    viewHeight + headroom,
    textureBoxes,
    window.devicePixelRatio,
    transformScale(baseTransform)
  );
  const hostRect = host.getBoundingClientRect();
  const overlayHostRect = overlayHost.getBoundingClientRect();
  const overlay = document.createElement("div");
  overlay.className =
    "manga-reader-flip-overlay manga-reader-flip-canvas-overlay";
  overlay.setAttribute("aria-hidden", "true");
  Object.assign(overlay.style, {
    position: "absolute",
    left: `${hostRect.left - overlayHostRect.left}px`,
    top: `${hostRect.top - overlayHostRect.top}px`,
    width: `${layout.width}px`,
    height: `${layout.height}px`,
    zIndex: "5",
    pointerEvents: "none",
    overflow: "visible",
    transformOrigin: transformOrigin || "50% 50%",
  });
  if (baseTransform) overlay.style.transform = baseTransform;
  const canvasStyle = {
    position: "absolute",
    left: `${viewX}px`,
    top: `${viewTop - headroom}px`,
    width: `${viewWidth}px`,
    height: `${viewHeight + headroom}px`,
    display: "block",
    pointerEvents: "none",
  };
  return {
    overlay,
    canvasStyle,
    layoutWidth: layout.width,
    layoutHeight: layout.height,
    viewX,
    viewTop,
    viewWidth,
    viewHeight,
    dpr,
    originX: hostRect.left,
    originY: hostRect.top,
  };
}

function watchContextLoss(
  mesh: MeshCurlRenderer | null,
  onLost: () => void
): () => void {
  if (!mesh) return () => undefined;
  mesh.canvas.addEventListener("webglcontextlost", onLost);
  return () => {
    mesh.canvas.removeEventListener("webglcontextlost", onLost);
  };
}

const SHADOW_MASK_PIXELS = 150_000;
const CURL_IDLE_RELEASE_MS = 10_000;
let shadowMaskCanvas: HTMLCanvasElement | null = null;
let shadowMaskContext: CanvasRenderingContext2D | null = null;
let shadowMaskSupportsBlur: boolean | null = null;
let releaseTimer: number | null = null;

function cancelScheduledRelease(): void {
  if (releaseTimer !== null) window.clearTimeout(releaseTimer);
  releaseTimer = null;
}

/** Drops the offscreen canvases kept for reuse, once no curl is running. */
export function releaseCurlResources(): void {
  if (activeCurls > 0) return;
  cancelScheduledRelease();
  for (const texture of [cachedFrontTexture, cachedBackTexture]) {
    if (!texture) continue;
    texture.width = 0;
    texture.height = 0;
  }
  cachedFrontTexture = null;
  cachedBackTexture = null;
  if (shadowMaskCanvas) {
    shadowMaskCanvas.width = 0;
    shadowMaskCanvas.height = 0;
  }
  shadowMaskCanvas = null;
  shadowMaskContext = null;
  shadowMaskSupportsBlur = null;
}

function beginCurl(): void {
  cancelScheduledRelease();
  activeCurls += 1;
}

/** Keeps the offscreen canvases for the next turn, releasing them once idle. */
function leaveCurl(): void {
  activeCurls = Math.max(0, activeCurls - 1);
  if (activeCurls > 0) return;
  releaseTimer = window.setTimeout(() => {
    releaseTimer = null;
    releaseCurlResources();
  }, CURL_IDLE_RELEASE_MS);
}

function getShadowMaskCanvas(): HTMLCanvasElement | null {
  if (!shadowMaskCanvas) {
    const canvas = document.createElement("canvas");
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return null;
    shadowMaskCanvas = canvas;
    shadowMaskContext = ctx;
    shadowMaskSupportsBlur = canvasSupportsBlur(ctx);
  }
  return shadowMaskCanvas;
}

/** Reused low-resolution shadow canvas, composited over the DOM pages. */
function paintShadowMask(
  scene: {
    geom: CurlGeom;
    pageSpan: CurlBox;
    clipRects: CurlBox[];
    tuning: CurlTuning;
  },
  t: number,
  alpha: number,
  phi: number,
  hinge: number
): HTMLCanvasElement | null {
  const canvas = getShadowMaskCanvas();
  const ctx = shadowMaskContext;
  if (!canvas || !ctx) return null;
  const { geom, pageSpan, clipRects, tuning } = scene;
  const area = pageSpan.w * pageSpan.h;
  if (area <= 0) return null;
  const scale = Math.min(0.25, Math.sqrt(SHADOW_MASK_PIXELS / area));
  const width = Math.max(1, Math.round(pageSpan.w * scale));
  const height = Math.max(1, Math.round(pageSpan.h * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  paintCurlShadow(
    ctx,
    {
      geom,
      pageSpan,
      clipRects,
      tuning,
      supportsBlur: shadowMaskSupportsBlur === true,
      scale,
    },
    t,
    alpha,
    phi,
    hinge
  );
  return canvas;
}

interface CurlRole {
  box: CurlBox;
  page: HTMLElement;
}

interface ResolvedRoles {
  static: CurlRole | null;
  front: CurlRole;
  back: CurlRole;
  bottom: CurlRole | null;
}

/** Maximum pixel difference still treated as the same box position. */
export const BOX_TOLERANCE = 0.5;
/** Largest gap in pixels between paired spread pages. */
export const MAX_GAP = 8;
const SIZE_TOLERANCE_RATIO = 0.05;
const SIZE_TOLERANCE_MIN_PX = 2;

/**
 * Whether every box position and size is finite.
 *
 * @param box - Page box to validate
 * @returns True when every value is finite and the box has positive size
 */
export function isFiniteBox(box: CurlBox): boolean {
  return (
    Number.isFinite(box.x) &&
    Number.isFinite(box.y) &&
    Number.isFinite(box.w) &&
    Number.isFinite(box.h) &&
    box.w > 1 &&
    box.h > 1
  );
}

/**
 * Whether two page boxes are close enough in size to share one leaf.
 *
 * Repeated scans in a volume can differ a little in aspect ratio, so their
 * laid-out widths drift by a few pixels. That drift is absorbed by morphing
 * the leaf between the old and new boxes instead of falling back to a fade.
 *
 * @param a - First page box
 * @param b - Second page box
 * @returns True when the widths and heights differ within tolerance
 */
export function boxSizesClose(a: CurlBox, b: CurlBox): boolean {
  const widthTolerance = Math.max(
    SIZE_TOLERANCE_MIN_PX,
    SIZE_TOLERANCE_RATIO * Math.max(a.w, b.w)
  );
  const heightTolerance = Math.max(
    SIZE_TOLERANCE_MIN_PX,
    SIZE_TOLERANCE_RATIO * Math.max(a.h, b.h)
  );
  return (
    Math.abs(a.w - b.w) <= widthTolerance &&
    Math.abs(a.h - b.h) <= heightTolerance
  );
}

/**
 * Whether two boxes occupy the same page slot.
 *
 * @param a - First page box
 * @param b - Second page box
 * @returns True when the boxes share a top edge and horizontal center
 */
export function boxesShareSlot(a: CurlBox, b: CurlBox): boolean {
  if (Math.abs(a.y - b.y) > BOX_TOLERANCE) return false;
  const centerDistance = Math.abs(a.x + a.w / 2 - (b.x + b.w / 2));
  return (
    centerDistance <=
    Math.max(SIZE_TOLERANCE_MIN_PX, SIZE_TOLERANCE_RATIO * Math.max(a.w, b.w))
  );
}

/**
 * Maps old and new screen pages onto the physical sheet roles.
 *
 * A double-to-double turn fills all four roles. A turn between a spread and a
 * single page leaves the single on the side where the leaf is being turned from
 * or lands on, so one role on the old or new side stays empty.
 */
function resolveRoles(input: {
  previous: CanvasCurlInput["previous"];
  next: CanvasCurlInput["next"];
  leafFromRight: boolean;
}): ResolvedRoles | null {
  const { previous, next, leafFromRight } = input;
  if (
    previous.pages.length !== previous.boxes.length ||
    next.pages.length !== next.boxes.length
  ) {
    return null;
  }
  if (previous.pages.length === 2 && next.pages.length === 2) {
    const oldLeft = previous.boxes[0];
    const oldRight = previous.boxes[1];
    const newLeft = next.boxes[0];
    const newRight = next.boxes[1];
    if (!oldLeft || !oldRight || !newLeft || !newRight) return null;
    if (leafFromRight) {
      return {
        static: { box: oldLeft, page: previous.pages[0] },
        front: { box: oldRight, page: previous.pages[1] },
        back: { box: newLeft, page: next.pages[0] },
        bottom: { box: newRight, page: next.pages[1] },
      };
    }
    return {
      static: { box: oldRight, page: previous.pages[1] },
      front: { box: oldLeft, page: previous.pages[0] },
      back: { box: newRight, page: next.pages[1] },
      bottom: { box: newLeft, page: next.pages[0] },
    };
  }

  const pairIsNext = next.pages.length === 2;
  if (!pairIsNext && previous.pages.length !== 2) return null;
  if (pairIsNext && previous.pages.length !== 1) return null;
  const pair = pairIsNext ? next.boxes : previous.boxes;
  const leftSlot = pair[0];
  const rightSlot = pair[1];
  if (!leftSlot || !rightSlot) return null;
  if (Math.abs(leftSlot.y - rightSlot.y) > BOX_TOLERANCE) return null;
  const gap = rightSlot.x - (leftSlot.x + leftSlot.w);
  if (!Number.isFinite(gap) || gap < -BOX_TOLERANCE || gap > MAX_GAP) {
    return null;
  }

  if (pairIsNext) {
    const single = previous.boxes[0];
    const singlePage = previous.pages[0];
    if (!single || !singlePage) return null;
    if (leafFromRight) {
      if (!boxesShareSlot(single, rightSlot)) return null;
      return {
        static: null,
        front: { box: single, page: singlePage },
        back: { box: leftSlot, page: next.pages[0] },
        bottom: { box: rightSlot, page: next.pages[1] },
      };
    }
    if (!boxesShareSlot(single, leftSlot)) return null;
    return {
      static: null,
      front: { box: single, page: singlePage },
      back: { box: rightSlot, page: next.pages[1] },
      bottom: { box: leftSlot, page: next.pages[0] },
    };
  }

  const single = next.boxes[0];
  const singlePage = next.pages[0];
  if (!single || !singlePage) return null;
  if (leafFromRight) {
    if (!boxesShareSlot(single, leftSlot)) return null;
    return {
      static: { box: leftSlot, page: previous.pages[0] },
      front: { box: rightSlot, page: previous.pages[1] },
      back: { box: single, page: singlePage },
      bottom: null,
    };
  }
  if (!boxesShareSlot(single, rightSlot)) return null;
  return {
    static: { box: rightSlot, page: previous.pages[1] },
    front: { box: leftSlot, page: previous.pages[0] },
    back: { box: single, page: singlePage },
    bottom: null,
  };
}

/**
 * Plays a canvas page curl, or returns null without a 2D context.
 *
 * @param input - Page boxes, images and timing for the turn
 * @returns The animation handle, or null when the turn cannot be rendered
 */
export function playCanvasCurl(
  input: CanvasCurlInput
): CanvasCurlHandle | null {
  if (typeof CanvasRenderingContext2D === "undefined") return null;
  const {
    host,
    overlayHost,
    container,
    width,
    height,
    baseTransform,
    transformOrigin,
    resolveImage,
    previous,
    next,
    leafFromRight,
    duration,
  } = input;
  if (
    width <= 0 ||
    height <= 0 ||
    !host.isConnected ||
    !overlayHost.isConnected
  ) {
    return null;
  }
  const roles = resolveRoles({ previous, next, leafFromRight });
  if (!roles) return null;
  const roleBoxes = [
    roles.static?.box,
    roles.front.box,
    roles.back.box,
    roles.bottom?.box,
  ].filter((box): box is CurlBox => Boolean(box));
  if (!roleBoxes.every(isFiniteBox)) return null;
  const referenceBox = roleBoxes[0];
  if (!referenceBox) return null;
  if (!roleBoxes.every((box) => boxSizesClose(referenceBox, box))) {
    return null;
  }
  if (
    !roles.back.page.isConnected ||
    (roles.bottom && !roles.bottom.page.isConnected)
  ) {
    return null;
  }
  const staticImage = roles.static
    ? pageImage(roles.static.page, resolveImage)
    : null;
  const frontImage = pageImage(roles.front.page, resolveImage);
  const backImage = pageImage(roles.back.page, resolveImage);
  const bottomImage = roles.bottom
    ? pageImage(roles.bottom.page, resolveImage)
    : null;
  if (
    !frontImage ||
    !backImage ||
    (roles.static && !staticImage) ||
    (roles.bottom && !bottomImage)
  ) {
    return null;
  }

  const frontBox = roles.front.box;
  const backBox = roles.back.box;
  const headroom = topLiftHeadroom(
    Math.max(frontBox.w, backBox.w),
    CURL_TUNING
  );
  const {
    overlay,
    canvasStyle,
    layoutWidth,
    layoutHeight,
    viewX,
    viewTop,
    viewWidth,
    viewHeight,
    dpr,
    originX,
    originY,
  } = createCurlView({
    host,
    overlayHost,
    container,
    width,
    height,
    baseTransform,
    transformOrigin,
    boxes: roleBoxes,
    textureBoxes: [frontBox, backBox],
    headroom,
  });
  const hingeFrom = leafFromRight ? frontBox.x : frontBox.x + frontBox.w;
  const hingeTo = leafFromRight ? backBox.x + backBox.w : backBox.x;
  const geom: CurlGeom = {
    hingeFrom: hingeFrom - viewX,
    hingeTo: hingeTo - viewX,
    pageTopFrom: frontBox.y - viewTop,
    pageTopTo: backBox.y - viewTop,
    WFrom: frontBox.w,
    WTo: backBox.w,
    HFrom: frontBox.h,
    HTo: backBox.h,
    dir: leafFromRight ? 1 : -1,
  };
  const pageSpan: CurlBox = { x: 0, y: 0, w: viewWidth, h: viewHeight };
  const clipRects: CurlBox[] = [];
  for (const [role, image] of [
    [roles.static, staticImage],
    [roles.bottom, bottomImage],
  ] as const) {
    if (!role || !image) continue;
    const rect = imageBoxRect(image, role.box, originX, originY);
    clipRects.push({
      x: rect.x - viewX,
      y: rect.y - viewTop,
      w: rect.w,
      h: rect.h,
    });
  }

  const frontTexture = createRoleTexture(
    frontImage,
    roles.front.box,
    dpr,
    originX,
    originY,
    cachedFrontTexture
  );
  const backTexture = createRoleTexture(
    backImage,
    roles.back.box,
    dpr,
    originX,
    originY,
    cachedBackTexture
  );
  if (!frontTexture || !backTexture) return null;

  const mesh = MeshCurlRenderer.acquire();
  let glActive = false;
  if (mesh) {
    mesh.canvas.className = "manga-reader-flip-mesh";
    Object.assign(mesh.canvas.style, canvasStyle);
    mesh.resize(
      Math.max(1, Math.round(viewWidth * dpr)),
      Math.max(1, Math.round((viewHeight + headroom) * dpr))
    );
    mesh.configure({
      geom,
      width: viewWidth,
      height: viewHeight,
      headroom,
      tuning: CURL_TUNING,
      halfTurn: false,
    });
    mesh.setPageTextures(frontTexture, backTexture);
    try {
      glActive = mesh.render(0);
    } catch {
      glActive = false;
    }
  }

  let fallbackCanvas: HTMLCanvasElement | null = null;
  let renderer: CurlCanvasRenderer | null = null;
  if (!glActive) {
    const canvas = document.createElement("canvas");
    canvas.className = "manga-reader-flip-canvas";
    Object.assign(canvas.style, canvasStyle);
    canvas.width = Math.max(1, Math.round(viewWidth * dpr));
    canvas.height = Math.max(1, Math.round((viewHeight + headroom) * dpr));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    renderer = new CurlCanvasRenderer({
      ctx,
      headroom,
      scaleX: canvas.width / viewWidth,
      scaleY: canvas.height / (viewHeight + headroom),
      pageSpan,
      geom,
      frontTexture,
      backTexture,
      clipRects,
      tuning: CURL_TUNING,
    });
    try {
      renderer.render(0);
    } catch {
      return null;
    }
    fallbackCanvas = canvas;
  }

  const flatLayer = document.createElement("div");
  flatLayer.className = "manga-reader-flip-flat";
  Object.assign(flatLayer.style, {
    position: "absolute",
    left: "0px",
    top: "0px",
    width: `${layoutWidth}px`,
    height: `${layoutHeight}px`,
    overflow: "hidden",
    pointerEvents: "none",
  });
  const staticClone = roles.static
    ? clonePageForBox(roles.static.page, roles.static.box)
    : null;
  const frontClone = clonePageForBox(roles.front.page, roles.front.box);
  if (staticClone) flatLayer.appendChild(staticClone);
  flatLayer.appendChild(frontClone);
  overlay.appendChild(flatLayer);
  const activeCanvas = glActive && mesh ? mesh.canvas : fallbackCanvas;
  if (!activeCanvas) return null;
  if (glActive && mesh) {
    const shadowCanvas = getShadowMaskCanvas();
    if (shadowCanvas) {
      shadowCanvas.className = "manga-reader-flip-shadow-canvas";
      Object.assign(shadowCanvas.style, {
        position: "absolute",
        left: `${viewX}px`,
        top: `${viewTop}px`,
        width: `${viewWidth}px`,
        height: `${viewHeight}px`,
        display: "block",
        pointerEvents: "none",
      });
      overlay.appendChild(shadowCanvas);
    }
  }
  overlay.appendChild(activeCanvas);
  overlayHost.appendChild(overlay);
  const backVisibility = roles.back.page.style.visibility;
  roles.back.page.style.visibility = "hidden";
  let frontHidden = false;
  const hideFrontClone = (): void => {
    if (frontHidden) return;
    frontHidden = true;
    frontClone.style.visibility = "hidden";
  };
  let domSettled = false;
  const settleDom = (): void => {
    if (domSettled) return;
    domSettled = true;
    frontClone.style.visibility = "hidden";
    if (staticClone) staticClone.style.visibility = "hidden";
    roles.back.page.style.visibility = backVisibility;
  };
  for (const page of [...previous.pages, ...next.pages]) {
    const image = page.querySelector("img");
    if (image && typeof image.decode === "function") {
      void image.decode().catch(() => undefined);
    }
  }

  let resolveFinished: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });
  let rafHandle = 0;
  let done = false;
  let startedAt: number | null = null;
  let settleFrames = 0;
  let lastLiveTransform = container.style.transform;
  const raf =
    typeof window.requestAnimationFrame === "function"
      ? window.requestAnimationFrame.bind(window)
      : (callback: FrameRequestCallback) =>
          window.setTimeout(() => callback(performance.now()), 16);
  const caf =
    typeof window.cancelAnimationFrame === "function"
      ? window.cancelAnimationFrame.bind(window)
      : (handle: number) => window.clearTimeout(handle);

  cachedFrontTexture = frontTexture;
  cachedBackTexture = backTexture;
  beginCurl();
  let stopContextLoss = (): void => undefined;
  const cleanup = (): void => {
    if (done) return;
    done = true;
    if (rafHandle) caf(rafHandle);
    stopContextLoss();
    window.removeEventListener("resize", cleanup);
    document.removeEventListener("fullscreenchange", cleanup);
    staticClone?.remove();
    frontClone.remove();
    roles.back.page.style.visibility = backVisibility;
    overlay.remove();
    if (fallbackCanvas) {
      fallbackCanvas.width = 0;
      fallbackCanvas.height = 0;
    }
    leaveCurl();
    resolveFinished();
  };

  const draw = (t: number): boolean => {
    const live = container.style.transform;
    if (live !== lastLiveTransform) {
      overlay.style.transform = live || baseTransform;
      lastLiveTransform = live;
    }
    try {
      if (glActive && mesh) {
        const { alpha, phi } = shapeAt(t, CURL_TUNING);
        const hinge = lerp(geom.hingeFrom, geom.hingeTo, t);
        paintShadowMask(
          { geom, pageSpan, clipRects, tuning: CURL_TUNING },
          t,
          alpha,
          phi,
          hinge
        );
        if (!mesh.render(t)) return false;
      } else if (renderer) {
        renderer.render(t);
      }
      return true;
    } catch {
      return false;
    }
  };

  stopContextLoss = watchContextLoss(glActive ? mesh : null, cleanup);
  window.addEventListener("resize", cleanup);
  document.addEventListener("fullscreenchange", cleanup);

  const averageWidth = (frontBox.w + backBox.w) / 2;
  const travel = 2 * averageWidth - viewHeight / 10;
  const effectiveDuration =
    duration > 0 ? duration * Math.min(1, Math.max(0, travel) / 1000) : 0;
  const tick = (now: number): void => {
    if (done) return;
    if (startedAt === null) startedAt = now;
    const t =
      effectiveDuration > 0
        ? Math.min((now - startedAt) / effectiveDuration, 1)
        : 1;
    if (t < 1) {
      if (t > 0) hideFrontClone();
      if (!draw(t)) {
        cleanup();
        return;
      }
      rafHandle = raf(tick);
      return;
    }
    if (settleFrames < 1) {
      settleDom();
      settleFrames++;
      if (!draw(1)) {
        cleanup();
        return;
      }
      rafHandle = raf(tick);
      return;
    }
    cleanup();
  };
  rafHandle = raf(tick);
  return { cancel: cleanup, finished };
}

/**
 * Canvas leaf for single-page turns, clipped to the page box.
 *
 * There is no second half to land on, so the page curls away from its free edge
 * to the spine across a half turn and the next page DOM is revealed beneath it.
 * The sheet carries the same image on both faces, and only the part inside this
 * page's own rectangle is drawn.
 *
 * @param input - Page box, images and timing for the turn
 * @returns The animation handle, or null when the turn cannot be rendered
 */
export function playCanvasSingleCurl(
  input: CanvasCurlInput
): CanvasCurlHandle | null {
  if (typeof CanvasRenderingContext2D === "undefined") return null;
  const {
    host,
    overlayHost,
    container,
    width,
    height,
    baseTransform,
    transformOrigin,
    resolveImage,
    previous,
    next,
    leafFromRight,
    duration,
  } = input;
  if (
    width <= 0 ||
    height <= 0 ||
    !host.isConnected ||
    !overlayHost.isConnected
  ) {
    return null;
  }
  if (
    previous.pages.length !== 1 ||
    previous.boxes.length !== 1 ||
    next.pages.length !== 1 ||
    next.boxes.length !== 1
  ) {
    return null;
  }
  const box = previous.boxes[0];
  const target = next.boxes[0];
  if (!box || !target) return null;
  if (!isFiniteBox(box) || !isFiniteBox(target)) return null;
  if (!boxSizesClose(box, target)) return null;
  const oldPage = previous.pages[0];
  const newPage = next.pages[0];
  if (!oldPage || !newPage?.isConnected) return null;
  const oldImage = pageImage(oldPage, resolveImage);
  if (!oldImage) return null;
  const headroom = topLiftHeadroom(Math.max(box.w, target.w), CURL_TUNING);
  const {
    overlay,
    canvasStyle,
    viewX,
    viewTop,
    viewWidth,
    viewHeight,
    dpr,
    originX,
    originY,
  } = createCurlView({
    host,
    overlayHost,
    container,
    width,
    height,
    baseTransform,
    transformOrigin,
    boxes: [box, target],
    textureBoxes: [box],
    headroom,
  });
  const hingeFrom = leafFromRight ? box.x : box.x + box.w;
  const hingeTo = leafFromRight ? target.x : target.x + target.w;
  const geom: CurlGeom = {
    hingeFrom: hingeFrom - viewX,
    hingeTo: hingeTo - viewX,
    pageTopFrom: box.y - viewTop,
    pageTopTo: target.y - viewTop,
    WFrom: box.w,
    WTo: target.w,
    HFrom: box.h,
    HTo: target.h,
    dir: leafFromRight ? 1 : -1,
  };
  const pageSpan: CurlBox = { x: 0, y: 0, w: viewWidth, h: viewHeight };
  const newImage = pageImage(newPage, resolveImage) ?? oldImage;
  const imageRect = imageBoxRect(newImage, target, originX, originY);
  const clipRects: CurlBox[] = [
    {
      x: imageRect.x - viewX,
      y: imageRect.y - viewTop,
      w: imageRect.w,
      h: imageRect.h,
    },
  ];

  const frontTexture = createRoleTexture(
    oldImage,
    box,
    dpr,
    originX,
    originY,
    cachedFrontTexture
  );
  if (!frontTexture) return null;

  const mesh = MeshCurlRenderer.acquire();
  let glActive = false;
  if (mesh) {
    mesh.canvas.className = "manga-reader-flip-mesh";
    Object.assign(mesh.canvas.style, canvasStyle);
    mesh.resize(
      Math.max(1, Math.round(viewWidth * dpr)),
      Math.max(1, Math.round((viewHeight + headroom) * dpr))
    );
    mesh.configure({
      geom,
      width: viewWidth,
      height: viewHeight,
      headroom,
      tuning: CURL_TUNING,
      halfTurn: true,
    });
    mesh.setPageTextures(frontTexture, null);
    try {
      glActive = mesh.render(0);
    } catch {
      glActive = false;
    }
  }

  let fallbackCanvas: HTMLCanvasElement | null = null;
  let renderer: CurlCanvasRenderer | null = null;
  if (!glActive) {
    const canvas = document.createElement("canvas");
    canvas.className = "manga-reader-flip-canvas";
    Object.assign(canvas.style, canvasStyle);
    canvas.width = Math.max(1, Math.round(viewWidth * dpr));
    canvas.height = Math.max(1, Math.round((viewHeight + headroom) * dpr));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    renderer = new CurlCanvasRenderer({
      ctx,
      headroom,
      scaleX: canvas.width / viewWidth,
      scaleY: canvas.height / (viewHeight + headroom),
      pageSpan,
      geom,
      frontTexture,
      backTexture: frontTexture,
      clipRects,
      tuning: CURL_TUNING,
      halfTurn: true,
    });
    try {
      renderer.render(0);
    } catch {
      return null;
    }
    fallbackCanvas = canvas;
  }

  const oldClone = clonePageForBox(oldPage, box);
  overlay.appendChild(oldClone);
  const activeCanvas = glActive && mesh ? mesh.canvas : fallbackCanvas;
  if (!activeCanvas) return null;
  if (glActive && mesh) {
    const shadowCanvas = getShadowMaskCanvas();
    if (shadowCanvas) {
      shadowCanvas.className = "manga-reader-flip-shadow-canvas";
      Object.assign(shadowCanvas.style, {
        position: "absolute",
        left: `${viewX}px`,
        top: `${viewTop}px`,
        width: `${viewWidth}px`,
        height: `${viewHeight}px`,
        display: "block",
        pointerEvents: "none",
      });
      overlay.appendChild(shadowCanvas);
    }
  }
  overlay.appendChild(activeCanvas);
  overlayHost.appendChild(overlay);
  let oldHidden = false;
  const hideOld = (): void => {
    if (oldHidden) return;
    oldHidden = true;
    oldClone.style.visibility = "hidden";
  };
  for (const page of [oldPage, newPage]) {
    const image = page.querySelector("img");
    if (image && typeof image.decode === "function") {
      void image.decode().catch(() => undefined);
    }
  }

  let resolveFinished: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });
  let rafHandle = 0;
  let done = false;
  let startedAt: number | null = null;
  let settleFrames = 0;
  let lastLiveTransform = container.style.transform;
  const raf =
    typeof window.requestAnimationFrame === "function"
      ? window.requestAnimationFrame.bind(window)
      : (callback: FrameRequestCallback) =>
          window.setTimeout(() => callback(performance.now()), 16);
  const caf =
    typeof window.cancelAnimationFrame === "function"
      ? window.cancelAnimationFrame.bind(window)
      : (handle: number) => window.clearTimeout(handle);

  cachedFrontTexture = frontTexture;
  beginCurl();
  let stopContextLoss = (): void => undefined;
  const cleanup = (): void => {
    if (done) return;
    done = true;
    if (rafHandle) caf(rafHandle);
    stopContextLoss();
    window.removeEventListener("resize", cleanup);
    document.removeEventListener("fullscreenchange", cleanup);
    oldClone.remove();
    overlay.remove();
    if (fallbackCanvas) {
      fallbackCanvas.width = 0;
      fallbackCanvas.height = 0;
    }
    leaveCurl();
    resolveFinished();
  };

  const draw = (t: number): boolean => {
    const live = container.style.transform;
    if (live !== lastLiveTransform) {
      overlay.style.transform = live || baseTransform;
      lastLiveTransform = live;
    }
    try {
      if (glActive && mesh) {
        const { alpha, phi } = shapeAt(t * 0.5, CURL_TUNING);
        const hinge = lerp(geom.hingeFrom, geom.hingeTo, t);
        paintShadowMask(
          { geom, pageSpan, clipRects, tuning: CURL_TUNING },
          t,
          alpha,
          phi,
          hinge
        );
        if (!mesh.render(t)) return false;
      } else if (renderer) {
        renderer.render(t);
      }
      return true;
    } catch {
      return false;
    }
  };

  stopContextLoss = watchContextLoss(glActive ? mesh : null, cleanup);
  window.addEventListener("resize", cleanup);
  document.addEventListener("fullscreenchange", cleanup);

  const averageWidth = (box.w + target.w) / 2;
  const averageHeight = (box.h + target.h) / 2;
  const travel = 2 * averageWidth - averageHeight / 10;
  const effectiveDuration =
    duration > 0 ? duration * Math.min(1, Math.max(0, travel) / 1000) : 0;
  const tick = (now: number): void => {
    if (done) return;
    if (startedAt === null) startedAt = now;
    const t =
      effectiveDuration > 0
        ? Math.min((now - startedAt) / effectiveDuration, 1)
        : 1;
    if (t < 1) {
      if (t > 0) hideOld();
      if (!draw(t)) {
        cleanup();
        return;
      }
      rafHandle = raf(tick);
      return;
    }
    if (settleFrames < 1) {
      hideOld();
      settleFrames++;
      if (!draw(1)) {
        cleanup();
        return;
      }
      rafHandle = raf(tick);
      return;
    }
    cleanup();
  };
  rafHandle = raf(tick);
  return { cancel: cleanup, finished };
}
