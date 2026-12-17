import type { Vector3 } from '../orientation/index.ts';
import {
  CASTER_GRID_SIZE,
  CASTER_TEXTURE_WIDTH,
  casterGrid,
  createCasterGridScratch,
  type CasterGrid,
  type CasterGridScratch
} from './castShadows.ts';
import type { FrameLighting } from './lighting.ts';
import { FLOATS_PER_VERTEX, type TriangleFrame } from './triangles.ts';

/// Eris in Filled Presentation: one WebGL2 program, flat colours, a depth buffer.
///
/// Damocles's original fill order is unrecovered, and a depth buffer is not a claim about it:
/// it draws the same picture any correct ordering would, except where faces are coplanar.
/// There draw order settles the tie. Every fragment's depth comes from its face's plane, and
/// faces sharing a plane carry the same plane bit for bit, so they tie exactly and `LEQUAL`
/// keeps the later one, as the painter's stream the plan follows would (#545).
/// Faces are flat in their catalogue colours with no lighting, which is what the Working
/// Authority shows outdoors (ADR 0043).
/// The shape follows the Flyover renderer rather than Targ's line-list `Renderer`, whose
/// batches are pixel-space lines under the C64 Reference Viewport.
///
/// Both programs read a plan vertex through the same fixed attribute positions, so binding
/// geometry needs no lookup.
const VERTEX_INPUTS = `
layout(location = 0) in vec3 view;
layout(location = 1) in vec3 colour;
layout(location = 2) in vec4 plane;`;

const VERTEX = `#version 300 es
${VERTEX_INPUTS}
uniform float aspect;
uniform float tangent;
uniform vec2 depthRange;
out vec3 faceColour;
out float viewDepth;
flat out vec4 facePlane;

void main() {
  faceColour = colour;
  viewDepth = view.z;
  facePlane = plane;
  float nearPlane = depthRange.x;
  float farPlane = depthRange.y;
  float depthA = (farPlane + nearPlane) / (farPlane - nearPlane);
  float depthB = (2.0 * farPlane * nearPlane) / (farPlane - nearPlane);
  gl_Position = vec4(
    view.x / (aspect * tangent),
    view.y / tangent,
    view.z * depthA - depthB,
    view.z
  );
}`;

/// Depth added per layer, in the [0, 1] window range, keeping every ground record behind every
/// structure and ahead of the Body's surface. Plane depth already ties a structure's base with
/// the record under it and draw order settles it; this is the margin for a record whose
/// placement height differs in its last bits. In distance it is six parts in a hundred
/// thousand.
const LAYER_DEPTH_BIAS = 4e-6;

/// The layer the Body's whole surface sits on: its base plane and the Damocles Island fills
/// painted over it, which are one surface in two colours and share a depth (#394).
const SURFACE_DEPTH_BIAS = 2 * LAYER_DEPTH_BIAS;

const STRIDE = FLOATS_PER_VERTEX * 4;
/// Attribute position in `VERTEX_INPUTS`, byte offset and float count in a plan vertex.
const COLOUR_ATTRIBUTES = [
  [0, 0, 3],
  [1, 12, 3],
  [2, 24, 4]
] as const;

/// Depth is logarithmic in view distance, written per fragment (#221). The fixed-point z/w
/// buffer spends nearly all its steps within a few hundred units of a 4-unit near plane; with
/// a far plane out at the sea horizon, a fill one unit under the recovered pads is
/// unresolvable a cell away. log2(1 + z) / log2(1 + far) keeps a constant relative
/// resolution, about one part in a million at any range.
///
/// The view depth itself is not interpolated from the corners but found where the pixel's ray
/// meets the face's plane (#545). Interpolation lands two coplanar faces built from different
/// triangles about a millionth apart, as much as a depth step, and they fought wherever no bias
/// had been added to settle them. The plane is flat per face and computed the same way at the
/// same pixel, so faces sharing one tie to the bit and draw order decides. A face without a
/// plane, or a ray that misses its plane in front of the eye, keeps the interpolated depth.
///
/// Each fragment finds its ray and plane depth once; the depth, Haze and Cast Shadow all read
/// them.
const LOG_DEPTH = `
uniform vec2 depthRange;
uniform float depthBias;
uniform float aspect;
uniform float tangent;
uniform vec2 viewport;
flat in vec4 facePlane;
// The pixel's ray from the eye, one unit deep.
vec3 pixelRay() {
  vec2 ndc = gl_FragCoord.xy / viewport * 2.0 - 1.0;
  return vec3(ndc.x * aspect * tangent, ndc.y * tangent, 1.0);
}
float planeDepth(vec3 ray, float interpolated) {
  float facing = dot(facePlane.xyz, ray);
  float depth = facing == 0.0 ? 0.0 : -facePlane.w / facing;
  return depth > 0.0 ? depth : interpolated;
}
// Haze (ADR 0088): the share of the horizon colour at the pixel's view distance, found where
// its ray meets the face's plane as the depth is. A scale of zero is no Haze.
uniform vec3 hazeColour;
uniform float hazeScale;
vec3 hazed(vec3 colour, vec3 ray, float depth) {
  if (hazeScale == 0.0) {
    return colour;
  }
  float range = length(ray) * depth;
  return mix(colour, hazeColour, 1.0 - exp2(-range * hazeScale));
}
float logDepth(float depth) {
  return log2(max(1.0 + depth, 1e-6)) / log2(1.0 + depthRange.y) + depthBias;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 faceColour;
in float viewDepth;
${LOG_DEPTH}
out vec4 pixel;
void main() {
  vec3 ray = pixelRay();
  float depth = planeDepth(ray, viewDepth);
  gl_FragDepth = logDepth(depth);
  pixel = vec4(hazed(faceColour, ray, depth), 1.0);
}`;

const PROJECT = `
uniform float aspect;
uniform float tangent;
uniform vec2 depthRange;
vec4 project(vec3 view) {
  float nearPlane = depthRange.x;
  float farPlane = depthRange.y;
  float depthA = (farPlane + nearPlane) / (farPlane - nearPlane);
  float depthB = (2.0 * farPlane * nearPlane) / (farPlane - nearPlane);
  return vec4(
    view.x / (aspect * tangent),
    view.y / tangent,
    view.z * depthA - depthB,
    view.z
  );
}`;

const LIT_VERTEX = `#version 300 es
${VERTEX_INPUTS}
${PROJECT}
out vec3 faceColour;
out vec3 viewPosition;
flat out vec4 facePlane;
void main() {
  faceColour = colour;
  viewPosition = view;
  facePlane = plane;
  gl_Position = project(view);
}`;

const LIT_FRAGMENT = `#version 300 es
precision highp float;
in vec3 faceColour;
in vec3 viewPosition;
${LOG_DEPTH}
uniform vec3 sunView;
uniform vec3 sunColour;
uniform vec3 ambientSky;
uniform vec3 ambientGround;
uniform float shadowDepth;
uniform highp sampler2D casterTriangles;
uniform highp isampler2D casterCells;
uniform highp isampler2D casterIndices;
uniform mat3 lightBasis;
uniform vec4 gridBounds;
uniform int gridSize;
out vec4 pixel;

ivec2 tableAt(int index) {
  return ivec2(index % ${CASTER_TEXTURE_WIDTH}, index / ${CASTER_TEXTURE_WIDTH});
}

// A Cast Shadow is a ray test against the casters (ADR 0069). Under an orthographic sun the ray
// from p toward DIALIS is one point of the light's plane, so every triangle that could block it
// is in that point's grid cell. Corners on a shared edge count for both triangles, so no
// pinhole opens along the seams. A triangle beyond p by less than the epsilon is p's own face
// or one coplanar with it.
float castShadow(vec3 p) {
  vec3 l = p * lightBasis;
  ivec2 cell = ivec2(floor((l.xy - gridBounds.xy) * gridBounds.zw));
  if (any(lessThan(cell, ivec2(0))) || any(greaterThanEqual(cell, ivec2(gridSize)))) {
    return 1.0;
  }
  ivec2 range = texelFetch(casterCells, cell, 0).xy;
  float epsilon = 0.05 + length(p) * 2e-5;
  for (int i = 0; i < range.y; i++) {
    int triangle = texelFetch(casterIndices, tableAt(range.x + i), 0).x;
    vec3 a = texelFetch(casterTriangles, tableAt(triangle * 3), 0).xyz;
    vec3 b = texelFetch(casterTriangles, tableAt(triangle * 3 + 1), 0).xyz;
    vec3 c = texelFetch(casterTriangles, tableAt(triangle * 3 + 2), 0).xyz;
    vec2 e0 = b.xy - a.xy;
    vec2 e1 = c.xy - a.xy;
    vec2 d = l.xy - a.xy;
    float area = e0.x * e1.y - e1.x * e0.y;
    if (abs(area) < 1e-9) {
      continue;
    }
    float u = (d.x * e1.y - e1.x * d.y) / area;
    float v = (e0.x * d.y - d.x * e0.y) / area;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.0 + 1e-6) {
      float z = a.z + u * (b.z - a.z) + v * (c.z - a.z);
      if (z > l.z + epsilon) {
        return 0.0;
      }
    }
  }
  return 1.0;
}

// The face's own normal, turned toward the eye as the screen-space one was: the eye is at the
// origin, so it is on the side the plane's offset is positive.
vec3 faceNormal() {
  if (dot(facePlane.xyz, facePlane.xyz) == 0.0) {
    return normalize(-cross(dFdx(viewPosition), dFdy(viewPosition)));
  }
  return facePlane.w < 0.0 ? -facePlane.xyz : facePlane.xyz;
}

void main() {
  vec3 ray = pixelRay();
  float depth = planeDepth(ray, viewPosition.z);
  vec3 n = faceNormal();
  float lambert = max(dot(n, sunView), 0.0);
  // The receiver point is where the pixel's ray meets the face's plane, as the depth is found.
  float shaded = lambert > 0.0 && shadowDepth > 0.0
    ? 1.0 - castShadow(ray * depth)
    : 0.0;
  // Up to 1 the depth takes away Sunlight; past it, the same share of the ambient fill.
  float shadow = 1.0 - min(shadowDepth, 1.0) * shaded;
  float fill = 1.0 - max(shadowDepth - 1.0, 0.0) * shaded;
  vec3 ambient = mix(ambientGround, ambientSky, n.y * 0.5 + 0.5) * fill;
  gl_FragDepth = logDepth(depth);
  pixel = vec4(
    hazed(faceColour * (ambient + sunColour * lambert * shadow), ray, depth),
    1.0
  );
}`;

const shader = (
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader => {
  const value = gl.createShader(type);
  if (value === null) {
    throw new Error('Could not allocate a view shader.');
  }
  gl.shaderSource(value, source);
  gl.compileShader(value);
  if (!gl.getShaderParameter(value, gl.COMPILE_STATUS)) {
    const detail = gl.getShaderInfoLog(value);
    gl.deleteShader(value);
    throw new Error(
      `Could not compile a view shader${detail ? `: ${detail}` : '.'}`
    );
  }
  return value;
};

const program = (
  gl: WebGL2RenderingContext,
  vertexSource = VERTEX,
  fragmentSource = FRAGMENT
): WebGLProgram => {
  const vertex = shader(gl, gl.VERTEX_SHADER, vertexSource);
  let fragment: WebGLShader | undefined;
  let value: WebGLProgram | null = null;
  try {
    fragment = shader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    value = gl.createProgram();
    if (value === null) {
      throw new Error('Could not allocate the view shader program.');
    }
    gl.attachShader(value, vertex);
    gl.attachShader(value, fragment);
    gl.linkProgram(value);
    if (!gl.getProgramParameter(value, gl.LINK_STATUS)) {
      const detail = gl.getProgramInfoLog(value);
      throw new Error(
        `Could not link the view renderer${detail ? `: ${detail}` : '.'}`
      );
    }
    return value;
  } catch (error) {
    if (value !== null) {
      gl.deleteProgram(value);
    }
    throw error;
  } finally {
    gl.deleteShader(vertex);
    if (fragment !== undefined) {
      gl.deleteShader(fragment);
    }
  }
};

/// The texture unit each caster table is read through.
const CASTER_UNITS = [
  ['casterTriangles', 0],
  ['casterCells', 1],
  ['casterIndices', 2]
] as const;

interface CasterTable {
  rows: number;
  readonly texture: WebGLTexture;
}

interface CasterTextures {
  readonly cells: CasterTable;
  readonly indices: CasterTable;
  readonly triangles: CasterTable;
}

interface EnhancedResources {
  readonly casterScratch: CasterGridScratch;
  readonly casterTextures: CasterTextures;
  readonly litProgram: LitProgram;
}

const growRows = (current: number, required: number): number => {
  if (current === 0) {
    return required;
  }
  let rows = current;
  while (rows < required) {
    rows *= 2;
  }
  return rows;
};

/// The frame keeps reversed copies for double-sided colour faces. A shadow caster only needs
/// one of two byte-identical, oppositely wound triangles; retaining both doubles every grid
/// cell's list for nothing.
export const shadowCasterVertices = (vertices: Float32Array): Float32Array => {
  const result = new Float32Array(vertices.length);
  const words = new Uint32Array(
    vertices.buffer,
    vertices.byteOffset,
    vertices.length
  );
  const seen = new Map<number, number[]>();
  const hashAt = (offset: number, reversed: boolean): number => {
    let hash = 2_166_136_261;
    for (let step = 0; step < 3; step += 1) {
      const vertex = reversed ? 2 - step : step;
      for (let value = 0; value < FLOATS_PER_VERTEX; value += 1) {
        hash = Math.imul(
          hash ^ words[offset + vertex * FLOATS_PER_VERTEX + value]!,
          16_777_619
        );
      }
    }
    return hash >>> 0;
  };
  const isReverseOf = (offset: number, previous: number): boolean => {
    for (let vertex = 0; vertex < 3; vertex += 1) {
      for (let value = 0; value < FLOATS_PER_VERTEX; value += 1) {
        if (
          words[offset + vertex * FLOATS_PER_VERTEX + value] !==
          words[previous + (2 - vertex) * FLOATS_PER_VERTEX + value]
        ) {
          return false;
        }
      }
    }
    return true;
  };
  const stride = 3 * FLOATS_PER_VERTEX;
  let written = 0;
  for (let offset = 0; offset < vertices.length; offset += stride) {
    const reversed = seen.get(hashAt(offset, true));
    if (reversed?.some(previous => isReverseOf(offset, previous)) === true) {
      continue;
    }
    const hash = hashAt(offset, false);
    const matching = seen.get(hash);
    if (matching === undefined) {
      seen.set(hash, [offset]);
    } else {
      matching.push(offset);
    }
    result.set(vertices.subarray(offset, offset + stride), written);
    written += stride;
  }
  return result.subarray(0, written);
};

const requiredUniform = (
  gl: WebGL2RenderingContext,
  shaderProgram: WebGLProgram,
  name: string
): WebGLUniformLocation => {
  const location = gl.getUniformLocation(shaderProgram, name);
  if (location === null) {
    if (gl.isContextLost()) {
      throw new Error(
        'The graphics context was lost. Reload the page to restore the view.'
      );
    }
    throw new Error(`view shader has no ${name} uniform.`);
  }
  return location;
};

/// The uniforms both view programs share: the projection, the depth and the Haze.
const SHARED_UNIFORMS = [
  'aspect',
  'tangent',
  'depthRange',
  'viewport',
  'depthBias',
  'hazeColour',
  'hazeScale'
] as const;

/// The lit program's uniforms besides the shared ones: Sunlight, ambient and the Cast Shadow
/// grid. The caster tables' sampler units are set once at link and not kept.
const LIT_UNIFORMS = [
  ...SHARED_UNIFORMS,
  'sunView',
  'sunColour',
  'ambientSky',
  'ambientGround',
  'shadowDepth',
  'lightBasis',
  'gridBounds',
  'gridSize'
] as const;

/// A linked program with its uniform locations, looked up once when it is linked. Any new
/// uniform in its shaders joins its name list.
interface ViewProgram<Names extends readonly string[]> {
  readonly program: WebGLProgram;
  readonly uniforms: Readonly<Record<Names[number], WebGLUniformLocation>>;
}

/// The unlit program, and what every draw helper needs of either program.
type SharedProgram = ViewProgram<typeof SHARED_UNIFORMS>;
type LitProgram = ViewProgram<typeof LIT_UNIFORMS>;

const viewProgram = <const Names extends readonly string[]>(
  gl: WebGL2RenderingContext,
  names: Names,
  vertexSource?: string,
  fragmentSource?: string
): ViewProgram<Names> => {
  const linked = program(gl, vertexSource, fragmentSource);
  try {
    const uniforms: Partial<Record<Names[number], WebGLUniformLocation>> = {};
    for (const name of names as readonly Names[number][]) {
      uniforms[name] = requiredUniform(gl, linked, name);
    }
    return {
      program: linked,
      uniforms: uniforms as Record<Names[number], WebGLUniformLocation>
    };
  } catch (error) {
    gl.deleteProgram(linked);
    throw error;
  }
};

export interface FrameRendererOptions {
  readonly cullBackFaces: boolean;
  /// Keep the canvas at the size its owner set rather than its element's: Targ's canvas is
  /// a fixed 1280 by 800 that both its renderers share (ADR 0087).
  readonly fixedSize?: true;
  readonly lighting?: true;
}

export interface LightingRender {
  /// The frame's Sunlight and ambient, with the sun turned into the plan's view space.
  readonly lighting: FrameLighting;
}

export class FrameRenderer {
  private readonly buffer: WebGLBuffer;
  private readonly skyBuffer: WebGLBuffer;
  private readonly canvas: HTMLCanvasElement;
  private enhanced: EnhancedResources | undefined;
  private readonly gl: WebGL2RenderingContext;
  private readonly unlitProgram: SharedProgram;
  private readonly contextLost: (event: Event) => void;
  private haze: TriangleFrame['haze'] = null;
  /// While glow halos draw, Haze fades them toward black: added light fades to nothing.
  private glowing = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly options: FrameRendererOptions,
    onContextLost: () => void
  ) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (gl === null) {
      throw new Error(
        'WebGL2 is unavailable. Enable hardware acceleration to use Enhanced presentation.'
      );
    }
    this.canvas = canvas;
    this.gl = gl;
    this.unlitProgram = viewProgram(gl, SHARED_UNIFORMS);
    const buffer = gl.createBuffer();
    const skyBuffer = gl.createBuffer();
    if (buffer === null || skyBuffer === null) {
      if (buffer !== null) {
        gl.deleteBuffer(buffer);
      }
      if (skyBuffer !== null) {
        gl.deleteBuffer(skyBuffer);
      }
      gl.deleteProgram(this.unlitProgram.program);
      throw new Error('Could not allocate the view geometry buffer.');
    }
    this.buffer = buffer;
    this.skyBuffer = skyBuffer;
    this.contextLost = event => {
      event.preventDefault();
      onContextLost();
    };
    canvas.addEventListener('webglcontextlost', this.contextLost);
  }

  get outputHeight(): number {
    if (this.options.fixedSize === true) {
      return this.canvas.height;
    }
    return Math.max(
      1,
      Math.round(this.canvas.clientHeight * window.devicePixelRatio)
    );
  }

  /// Size the canvas to its element, as each frame does first.
  resize(): void {
    if (this.options.fixedSize === true) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      return;
    }
    const ratio = window.devicePixelRatio;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const height = this.outputHeight;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.gl.viewport(0, 0, width, height);
  }

  /// Draw one plan.
  render(plan: TriangleFrame, enhanced?: LightingRender): void {
    const gl = this.gl;
    if (gl.isContextLost()) {
      throw new Error(
        'The graphics context was lost. Reload the page to restore the view.'
      );
    }
    this.resize();
    this.resetState();
    this.haze = plan.haze ?? null;
    if (enhanced !== undefined && this.options.lighting === true) {
      this.enhanced ??= this.createEnhanced(gl);
      const query = this.beginTiming();
      this.renderEnhanced(plan, enhanced, this.enhanced);
      this.endTiming(query);
      return;
    }
    gl.clearColor(plan.clear[0], plan.clear[1], plan.clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawSky(plan);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    this.cullAsConfigured();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, plan.vertices, gl.DYNAMIC_DRAW);
    this.bindGeometry(this.unlitProgram, this.buffer);
    this.setProjection(this.unlitProgram, plan);
    this.drawLayers(this.unlitProgram, plan);
  }

  dispose(): void {
    const gl = this.gl;
    this.canvas.removeEventListener('webglcontextlost', this.contextLost);
    gl.deleteBuffer(this.buffer);
    gl.deleteBuffer(this.skyBuffer);
    gl.deleteProgram(this.unlitProgram.program);
    if (this.enhanced !== undefined) {
      gl.deleteProgram(this.enhanced.litProgram.program);
      for (const table of Object.values(this.enhanced.casterTextures)) {
        gl.deleteTexture(table.texture);
      }
    }
  }

  private resetState(): void {
    const gl = this.gl;
    // Another renderer may share the context (Targ's, ADR 0087) on a vertex array of its own.
    gl.bindVertexArray(null);
    // Both programs read the same attribute positions, so they stay on for the whole frame.
    for (const [attribute] of COLOUR_ATTRIBUTES) {
      gl.enableVertexAttribArray(attribute);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true);
    gl.colorMask(true, true, true, true);
  }

  private cullAsConfigured(): void {
    const gl = this.gl;
    if (this.options.cullBackFaces) {
      gl.enable(gl.CULL_FACE);
      gl.frontFace(gl.CW);
      gl.cullFace(gl.BACK);
    } else {
      gl.disable(gl.CULL_FACE);
    }
  }

  /// The sky Bodies, painted over the sky fill in the plan's order with the depth buffer left
  /// alone, so everything drawn after covers them (#530). They are flat in both presentations;
  /// an Enhanced sky is #114's. The stars go first, as `$0503FE` runs before the sky pass
  /// (#578). The ground to the horizon follows the Bodies the same way, as `$0599D6` follows
  /// the sky pass (#573). Island fills follow the finite sea plane in drawLayers (#578).
  private drawSky(plan: TriangleFrame): void {
    const gl = this.gl;
    const sky = plan.skyVertices.length;
    const horizon = plan.horizonVertices.length;
    if (sky + horizon === 0) {
      return;
    }
    const vertices = new Float32Array(sky + horizon);
    vertices.set(plan.skyVertices);
    vertices.set(plan.horizonVertices, sky);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    this.bindGeometry(this.unlitProgram, this.skyBuffer);
    this.setProjection(this.unlitProgram, plan);
    gl.uniform1f(this.unlitProgram.uniforms.depthBias, 0);
    // The sky takes no Haze; the ground to the horizon is the world, and does.
    if (sky > 0) {
      this.applyHaze(this.unlitProgram, false);
      gl.drawArrays(gl.TRIANGLES, 0, sky / FLOATS_PER_VERTEX);
    }
    if (horizon > 0) {
      this.applyHaze(this.unlitProgram, true);
      gl.drawArrays(
        gl.TRIANGLES,
        sky / FLOATS_PER_VERTEX,
        horizon / FLOATS_PER_VERTEX
      );
    }
    gl.depthMask(true);
  }

  /// The frame's Haze on a program, or none where `on` is false or the frame has none.
  private applyHaze(target: SharedProgram, on: boolean): void {
    const gl = this.gl;
    const haze = on ? this.haze : null;
    this.uniform3(
      target.uniforms.hazeColour,
      this.glowing ? [0, 0, 0] : (haze?.colour ?? [0, 0, 0])
    );
    gl.uniform1f(
      target.uniforms.hazeScale,
      haze === null || haze === undefined ? 0 : 1 / haze.halfDistance
    );
  }

  /// Paint flat ink without changing the geometry's depth, then restore the main stream.
  private drawFlatLayer(
    vertices: Float32Array,
    plan: TriangleFrame,
    target: SharedProgram,
    farPlane = plan.farPlane
  ): void {
    if (vertices.length === 0) {
      return;
    }
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    this.bindGeometry(this.unlitProgram, this.skyBuffer);
    this.setProjection(this.unlitProgram, plan);
    gl.uniform2f(
      this.unlitProgram.uniforms.depthRange,
      plan.nearPlane,
      farPlane
    );
    this.applyHaze(this.unlitProgram, true);
    gl.uniform1f(this.unlitProgram.uniforms.depthBias, 0);
    gl.drawArrays(gl.TRIANGLES, 0, vertices.length / FLOATS_PER_VERTEX);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    this.cullAsConfigured();
    this.bindGeometry(target, this.buffer);
    this.setProjection(target, plan);
  }

  /// The Body's surface first, then the recovered ground records, then everything else, each
  /// layer a step nearer than the last so coplanar faces resolve the same way every frame.
  ///
  /// The surface is drawn as a painter's stream rather than through the depth buffer: its base
  /// plane and the island fills over it are the *same* plane in two colours — that is what land
  /// and sea are here — and no depth bias can order a tie. The attempt is instructive. An
  /// island fill is one polygon spanning the whole view, and interpolating its depth across a
  /// triangle millions of units on a side loses far more than a layer step, so the margin that
  /// settles it standing on the coast is larger than the one that settles it from altitude, and
  /// neither is a constant. Painting the islands over the base plane with the comparison off
  /// costs nothing, needs no constant, and is what the original's own surface stream does.
  /// Depth writes stay on, so the ground records and the structures that follow order against
  /// the surface normally.
  private drawLayers(target: SharedProgram, plan: TriangleFrame): void {
    const gl = this.gl;
    const bias = target.uniforms.depthBias;
    const fill = plan.fillTriangleCount * 3;
    const islands = plan.islandTriangleCount * 3;
    const ground = plan.groundTriangleCount * 3;
    const rest = plan.triangleCount * 3 - fill - islands - ground;
    this.applyHaze(target, true);
    gl.uniform1f(bias, SURFACE_DEPTH_BIAS);
    gl.depthFunc(gl.ALWAYS);
    gl.drawArrays(gl.TRIANGLES, 0, fill);
    // The finite sea plane can overlap land beyond the detailed far plane.
    // Paint the complete island silhouettes after it, so it cannot cut holes in them.
    this.drawFlatLayer(plan.horizonIslandVertices, plan, target);
    gl.uniform1f(bias, SURFACE_DEPTH_BIAS);
    gl.drawArrays(gl.TRIANGLES, fill, islands);
    if (plan.roadVertices !== undefined && plan.roadVertices.length !== 0) {
      // The recovered road pass paints over the island fill, before ground
      // records and objects. Use flat ink in both presets and leave depth alone.
      // Road reach is the altitude window, not the authored detailed-geometry
      // far plane. At orbital heights that plane would clip the whole network.
      this.drawFlatLayer(plan.roadVertices, plan, target, 1_000_000_000);
      this.addGlow(target, plan.roadGlowVertices, () =>
        this.drawFlatLayer(plan.roadGlowVertices!, plan, target, 1_000_000_000)
      );
    }
    gl.depthFunc(gl.LEQUAL);
    gl.uniform1f(bias, LAYER_DEPTH_BIAS);
    gl.drawArrays(gl.TRIANGLES, fill + islands, ground);
    gl.uniform1f(bias, 0);
    gl.drawArrays(gl.TRIANGLES, fill + islands + ground, rest);
    this.addGlow(target, plan.glowVertices, () => {
      // The halos sit in their strokes' planes, behind nearer faces, and mark no depth.
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, plan.glowVertices!, gl.DYNAMIC_DRAW);
      this.bindGeometry(target, this.skyBuffer);
      gl.disable(gl.CULL_FACE);
      gl.drawArrays(
        gl.TRIANGLES,
        0,
        plan.glowVertices!.length / FLOATS_PER_VERTEX
      );
      gl.depthMask(true);
      this.cullAsConfigured();
      this.bindGeometry(target, this.buffer);
    });
    this.drawViewFixed(plan);
  }

  /// Glow halos (#951) add their light over what is drawn, so overlapping halos brighten.
  /// In Haze they fade toward black, not the haze colour, or a distant halo would brighten
  /// the haze it sits in.
  private addGlow(
    target: SharedProgram,
    vertices: Float32Array | undefined,
    draw: () => void
  ): void {
    if (vertices === undefined || vertices.length === 0) {
      return;
    }
    const gl = this.gl;
    this.glowing = true;
    this.applyHaze(target, true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    draw();
    gl.disable(gl.BLEND);
    this.glowing = false;
    this.applyHaze(target, true);
  }

  /// The models fixed to the view, over everything: the depth buffer is cleared first, so
  /// they order only among themselves and nothing in the world cuts into them. They are drawn
  /// in their recovered colours in either preset: no Sunlight reaches inside a cab, and nothing
  /// in the world shades it.
  private drawViewFixed(plan: TriangleFrame): void {
    const vertices = plan.viewFixedVertices;
    if (vertices === undefined || vertices.length === 0) {
      return;
    }
    const gl = this.gl;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    this.cullAsConfigured();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    this.bindGeometry(this.unlitProgram, this.skyBuffer);
    this.setProjection(this.unlitProgram, plan);
    gl.uniform1f(this.unlitProgram.uniforms.depthBias, 0);
    // Nothing fixed to the view takes Haze: a cab is at the eye.
    this.applyHaze(this.unlitProgram, false);
    gl.drawArrays(gl.TRIANGLES, 0, vertices.length / FLOATS_PER_VERTEX);
  }

  private createEnhanced(gl: WebGL2RenderingContext): EnhancedResources {
    const createTable = (
      unit: number,
      internalFormat: number,
      format: number,
      type: number
    ): CasterTable => {
      const texture = gl.createTexture();
      if (texture === null) {
        throw new Error('Could not allocate a view caster table.');
      }
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindSampler(unit, null);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      // Minimal 1x1 storage keeps each sampler complete even before the first shadowed frame.
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        internalFormat,
        1,
        1,
        0,
        format,
        type,
        null
      );
      return { rows: 0, texture };
    };
    const casterTextures = {
      cells: createTable(1, gl.RG32I, gl.RG_INTEGER, gl.INT),
      indices: createTable(2, gl.R32I, gl.RED_INTEGER, gl.INT),
      triangles: createTable(0, gl.RGBA32F, gl.RGBA, gl.FLOAT)
    };
    const litProgram = viewProgram(gl, LIT_UNIFORMS, LIT_VERTEX, LIT_FRAGMENT);
    gl.useProgram(litProgram.program);
    for (const [name, unit] of CASTER_UNITS) {
      gl.uniform1i(requiredUniform(gl, litProgram.program, name), unit);
    }
    return {
      casterScratch: createCasterGridScratch(),
      casterTextures,
      litProgram
    };
  }

  private bindGeometry(target: SharedProgram, buffer: WebGLBuffer): void {
    const gl = this.gl;
    gl.useProgram(target.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [attribute, offset, size] of COLOUR_ATTRIBUTES) {
      gl.vertexAttribPointer(attribute, size, gl.FLOAT, false, STRIDE, offset);
    }
  }

  private setProjection(target: SharedProgram, plan: TriangleFrame): void {
    const gl = this.gl;
    gl.uniform1f(
      target.uniforms.aspect,
      this.canvas.width / this.canvas.height
    );
    gl.uniform1f(
      target.uniforms.tangent,
      Math.tan((plan.verticalFieldOfViewDegrees * Math.PI) / 360)
    );
    gl.uniform2f(target.uniforms.depthRange, plan.nearPlane, plan.farPlane);
    gl.uniform2f(
      target.uniforms.viewport,
      this.canvas.width,
      this.canvas.height
    );
  }

  private uniform3(
    location: WebGLUniformLocation,
    value: readonly [number, number, number] | Vector3
  ): void {
    if ('x' in value) {
      this.gl.uniform3f(location, value.x, value.y, value.z);
    } else {
      this.gl.uniform3f(location, value[0], value[1], value[2]);
    }
  }

  private readonly pendingTimings: WebGLQuery[] = [];

  /// #380 prototype instrumentation: when a page sets `__shadowTiming` to an array, each
  /// Enhanced frame's GPU time in milliseconds is pushed onto it once the GPU reports it.
  private beginTiming(): WebGLQuery | undefined {
    const gl = this.gl;
    const sink = (globalThis as Record<string, unknown>)['__shadowTiming'];
    const extension = Array.isArray(sink)
      ? (gl.getExtension('EXT_disjoint_timer_query_webgl2') as {
          readonly GPU_DISJOINT_EXT: number;
          readonly TIME_ELAPSED_EXT: number;
        } | null)
      : null;
    if (!Array.isArray(sink) || extension === null) {
      return undefined;
    }
    while (this.pendingTimings.length > 0) {
      const oldest = this.pendingTimings[0]!;
      if (!gl.getQueryParameter(oldest, gl.QUERY_RESULT_AVAILABLE)) {
        break;
      }
      this.pendingTimings.shift();
      if (!gl.getParameter(extension.GPU_DISJOINT_EXT)) {
        sink.push(gl.getQueryParameter(oldest, gl.QUERY_RESULT) / 1e6);
      }
      gl.deleteQuery(oldest);
    }
    const query = gl.createQuery();
    if (query === null) {
      return undefined;
    }
    gl.beginQuery(extension.TIME_ELAPSED_EXT, query);
    return query;
  }

  private endTiming(query: WebGLQuery | undefined): void {
    if (query === undefined) {
      return;
    }
    const gl = this.gl;
    const extension = gl.getExtension('EXT_disjoint_timer_query_webgl2') as {
      readonly TIME_ELAPSED_EXT: number;
    };
    gl.endQuery(extension.TIME_ELAPSED_EXT);
    this.pendingTimings.push(query);
  }

  private renderEnhanced(
    plan: TriangleFrame,
    frame: LightingRender,
    resources: EnhancedResources
  ): void {
    const gl = this.gl;

    gl.clearColor(plan.clear[0], plan.clear[1], plan.clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawSky(plan);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    this.cullAsConfigured();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, plan.vertices, gl.DYNAMIC_DRAW);
    const lit = resources.litProgram;
    this.bindGeometry(lit, this.buffer);
    this.setProjection(lit, plan);
    this.uniform3(lit.uniforms.sunView, frame.lighting.sunView);
    this.uniform3(lit.uniforms.sunColour, frame.lighting.sunColour);
    this.uniform3(lit.uniforms.ambientSky, frame.lighting.ambientSky);
    this.uniform3(lit.uniforms.ambientGround, frame.lighting.ambientGround);
    gl.uniform1f(lit.uniforms.shadowDepth, frame.lighting.shadowDepth);
    // Keep units 0..2 bound to format-matching caster tables even when shadows are off, in
    // case another renderer sharing the context (ADR 0087) bound textures of another type.
    this.bindCasterTextures(resources);
    if (frame.lighting.shadowDepth > 0) {
      // The Body's surface, the island fills and the ground records lie flat on the ground and
      // cannot shadow anything above them; only the structures cast.
      const structureStart =
        (plan.fillTriangleCount +
          plan.islandTriangleCount +
          plan.groundTriangleCount) *
        3 *
        FLOATS_PER_VERTEX;
      const casters = shadowCasterVertices(
        plan.vertices.subarray(structureStart)
      );
      this.uploadCasterGrid(
        resources,
        casterGrid(casters, frame.lighting.sunView, resources.casterScratch)
      );
    }
    this.drawLayers(lit, plan);
  }

  private bindCasterTextures(resources: EnhancedResources): void {
    const gl = this.gl;
    const bind = (unit: number, table: CasterTable): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindSampler(unit, null);
      gl.bindTexture(gl.TEXTURE_2D, table.texture);
    };
    bind(0, resources.casterTextures.triangles);
    bind(1, resources.casterTextures.cells);
    bind(2, resources.casterTextures.indices);
  }

  private uploadCasterGrid(
    resources: EnhancedResources,
    grid: CasterGrid
  ): void {
    const gl = this.gl;
    const { uniforms } = resources.litProgram;
    const upload = (
      unit: number,
      table: CasterTable,
      format: readonly [number, number, number],
      width: number,
      height: number,
      data: Float32Array | Int32Array
    ): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      if (height > table.rows) {
        const allocated = growRows(table.rows, height);
        table.rows = allocated;
        if (allocated === height) {
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            format[0],
            width,
            allocated,
            0,
            format[1],
            format[2],
            data
          );
          return;
        }
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          format[0],
          width,
          allocated,
          0,
          format[1],
          format[2],
          null
        );
      }
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        width,
        height,
        format[1],
        format[2],
        data
      );
    };
    upload(
      0,
      resources.casterTextures.triangles,
      [gl.RGBA32F, gl.RGBA, gl.FLOAT],
      CASTER_TEXTURE_WIDTH,
      grid.triangleRows,
      grid.triangles
    );
    upload(
      1,
      resources.casterTextures.cells,
      [gl.RG32I, gl.RG_INTEGER, gl.INT],
      CASTER_GRID_SIZE,
      CASTER_GRID_SIZE,
      grid.cells
    );
    upload(
      2,
      resources.casterTextures.indices,
      [gl.R32I, gl.RED_INTEGER, gl.INT],
      CASTER_TEXTURE_WIDTH,
      grid.indexRows,
      grid.indices
    );
    const [lx, ly, lz] = grid.basis;
    gl.uniformMatrix3fv(uniforms.lightBasis, false, [
      lx.x,
      lx.y,
      lx.z,
      ly.x,
      ly.y,
      ly.z,
      lz.x,
      lz.y,
      lz.z
    ]);
    gl.uniform4f(uniforms.gridBounds, ...grid.bounds);
    gl.uniform1i(uniforms.gridSize, CASTER_GRID_SIZE);
  }
}
