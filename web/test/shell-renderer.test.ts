import { describe, expect, test } from 'bun:test';

import {
  ReferenceViewport,
  viewportCentre,
  viewportScale
} from '../src/projection/index.ts';
import { ScenePalette, atariSTColour, c64Colour } from '../src/scene/index.ts';
import {
  GameplaySession,
  openingPlayer,
  sessionContent
} from '../src/session/index.ts';
import { defaultSettings } from '../src/settings/index.ts';
import { Renderer, planFrame } from '../src/shell/frame.ts';
import { createTargOrrery, type TargOrrery } from '../src/sky/index.ts';
import { World } from '../src/world/index.ts';
import { TARG_SYSTEM } from './fixtures/targSystem.ts';
import { loadPayload } from './replay/artifacts.ts';

const bundle = await loadPayload();
const world = new World(bundle);
const size = { height: 800, width: 1280 } as const;
const session = (): Promise<GameplaySession> =>
  GameplaySession.create(
    sessionContent(world, bundle, undefined),
    openingPlayer()
  );

interface UniformCall {
  readonly name: string;
  readonly values: readonly number[];
}

const uniformName = (location: WebGLUniformLocation | null): string =>
  (location as unknown as { readonly name: string }).name;

const fakeRenderer = (
  orrery?: TargOrrery
): {
  calls: string[];
  programs: number;
  renderer: Renderer;
  shaderSources: string[];
  uniforms: UniformCall[];
} => {
  const calls: string[] = [];
  const shaderSources: string[] = [];
  const uniforms: UniformCall[] = [];
  let programs = 0;
  const shader = {} as WebGLShader;
  const program = {} as WebGLProgram;
  const buffer = {} as WebGLBuffer;
  const gl = {
    activeTexture: () => undefined,
    ARRAY_BUFFER: 0x88_92,
    attachShader: (_program: WebGLProgram, _shader: WebGLShader) => undefined,
    bindBuffer: (_target: number, _buffer: WebGLBuffer | null) => undefined,
    bindFramebuffer: () => undefined,
    bindTexture: () => undefined,
    bindVertexArray: () => undefined,
    BLEND: 0x0b_71,
    blendEquation: () => undefined,
    blendFunc: (_source: number, _destination: number) =>
      calls.push('blend-function'),
    bufferData: (_target: number, _vertices: Float32Array, _usage: number) =>
      calls.push('buffer'),
    checkFramebufferStatus: () => 0x8c_d5,
    clear: (_mask: number) => calls.push('clear'),
    clearColor: (_red: number, _green: number, _blue: number, _alpha: number) =>
      calls.push('clear-colour'),
    COLOR_BUFFER_BIT: 0x40_00,
    COMPILE_STATUS: 0x8b_81,
    compileShader: (_shader: WebGLShader) => undefined,
    createBuffer: () => buffer,
    createFramebuffer: () => ({}),
    createProgram: () => {
      programs += 1;
      return program;
    },
    createShader: (_type: number) => shader,
    createTexture: () => ({}),
    createVertexArray: () => ({}),
    disable: (capability: number) =>
      calls.push(
        capability === 0x0b_71 ? 'blend:off' : `disable:${capability}`
      ),
    disableVertexAttribArray: (_index: number) => undefined,
    drawArrays: (mode: number, _first: number, _count: number) =>
      calls.push(`draw:${String(mode)}`),
    drawArraysInstanced: (
      mode: number,
      _first: number,
      _count: number,
      instances: number
    ) => calls.push(`instanced:${String(mode)}:${String(instances)}`),
    enable: (capability: number) =>
      calls.push(capability === 0x0b_71 ? 'blend:on' : `enable:${capability}`),
    enableVertexAttribArray: (_index: number) => undefined,
    FLOAT: 0x14_06,
    FRAGMENT_SHADER: 0x8b_30,
    FRAMEBUFFER_COMPLETE: 0x8c_d5,
    framebufferTexture2D: () => undefined,
    getAttribLocation: (_program: WebGLProgram, _name: string) => 0,
    getProgramInfoLog: (_program: WebGLProgram) => null,
    getProgramParameter: (_program: WebGLProgram, _parameter: number) => true,
    getShaderInfoLog: (_shader: WebGLShader) => null,
    getShaderParameter: (_shader: WebGLShader, _parameter: number) => true,
    getUniformLocation: (_program: WebGLProgram, name: string) =>
      ({ name }) as unknown as WebGLUniformLocation,
    LINES: 0x00_01,
    lineWidth: (width: number) => calls.push(`line-width:${String(width)}`),
    LINK_STATUS: 0x8b_82,
    linkProgram: (_program: WebGLProgram) => undefined,
    ONE_MINUS_SRC_ALPHA: 0x03_03,
    POINTS: 0x00_00,
    shaderSource: (_shader: WebGLShader, source: string) =>
      shaderSources.push(source),
    SRC_ALPHA: 0x03_02,
    STREAM_DRAW: 0x88_e0,
    texImage2D: () => undefined,
    texParameteri: () => undefined,
    TRIANGLE_FAN: 0x00_06,
    TRIANGLES: 0x00_04,
    uniform1f: (location: WebGLUniformLocation | null, value: number) => {
      calls.push('scalar-uniform');
      uniforms.push({ name: uniformName(location), values: [value] });
    },
    uniform1i: () => undefined,
    uniform2f: (
      _location: WebGLUniformLocation | null,
      _width: number,
      _height: number
    ) => {
      calls.push('viewport-uniform');
      uniforms.push({
        name: uniformName(_location),
        values: [_width, _height]
      });
    },
    uniform3f: (
      _location: WebGLUniformLocation | null,
      _red: number,
      _green: number,
      _blue: number
    ) => {
      calls.push('ink');
      uniforms.push({
        name: uniformName(_location),
        values: [_red, _green, _blue]
      });
    },
    useProgram: (_program: WebGLProgram | null) => undefined,
    VERTEX_SHADER: 0x8b_31,
    vertexAttrib3f: () => undefined,
    vertexAttribDivisor: (_index: number, divisor: number) =>
      calls.push(`divisor:${String(divisor)}`),
    vertexAttribPointer: (
      _index: number,
      _size: number,
      _type: number,
      _normalized: boolean,
      _stride: number,
      _offset: number
    ) => undefined,
    viewport: (_x: number, _y: number, _width: number, _height: number) =>
      calls.push('viewport')
  };
  const canvas = {
    getContext: () => gl,
    height: size.height,
    width: size.width
  };
  const renderer = new Renderer(canvas as unknown as HTMLCanvasElement, orrery);
  return {
    calls,
    renderer,
    // Read live rather than copied: the enhanced pipeline is compiled lazily, on the first
    // draw that asks for it.
    get programs() {
      return programs;
    },
    shaderSources,
    uniforms
  };
};

describe('a Session Snapshot planned for WebGL2', () => {
  test('shows the decoded Sights only while functional slot 40 is carried', async () => {
    const gameplay = await session();
    expect(planFrame(world, gameplay.snapshot, size).overlays).toEqual([]);

    gameplay.carry(39);
    expect(planFrame(world, gameplay.snapshot, size).overlays).toEqual([]);

    gameplay.carry(40);
    const authentic = planFrame(world, gameplay.snapshot, size);
    const enhanced = planFrame(
      world,
      gameplay.snapshot,
      size,
      undefined,
      defaultSettings().presentation
    );
    expect(authentic.overlays).toHaveLength(1);
    expect(enhanced.overlays).toEqual(authentic.overlays);
    expect(authentic.overlays[0]?.colour).toEqual(c64Colour(15)!);
    expect(authentic.overlays[0]?.vertices).toHaveLength(16 * 6 * 2);

    gameplay.drop(40);
    expect(planFrame(world, gameplay.snapshot, size).overlays).toEqual([]);
  });

  test('places and scales the fixed Reference Viewport bitmap without projection', async () => {
    const gameplay = await session();
    gameplay.carry(40);

    const reference = planFrame(world, gameplay.snapshot, {
      height: ReferenceViewport.height,
      width: ReferenceViewport.width
    }).overlays[0]!;
    expect(reference.origin).toEqual({ x: 136, y: 66 });
    expect(reference.pixelScale).toEqual({ x: 2, y: 2 });
    expect(Math.min(...reference.vertices.filter((_, i) => i % 2 === 0))).toBe(
      136
    );
    expect(Math.max(...reference.vertices.filter((_, i) => i % 2 === 0))).toBe(
      184
    );
    expect(Math.min(...reference.vertices.filter((_, i) => i % 2 === 1))).toBe(
      66
    );
    expect(Math.max(...reference.vertices.filter((_, i) => i % 2 === 1))).toBe(
      68
    );

    const doubled = planFrame(world, gameplay.snapshot, {
      height: ReferenceViewport.height * 2,
      width: ReferenceViewport.width * 2
    }).overlays[0]!;
    expect(Math.min(...doubled.vertices.filter((_, i) => i % 2 === 0))).toBe(
      272
    );
    expect(Math.max(...doubled.vertices.filter((_, i) => i % 2 === 0))).toBe(
      368
    );
    expect(Math.min(...doubled.vertices.filter((_, i) => i % 2 === 1))).toBe(
      132
    );
    expect(Math.max(...doubled.vertices.filter((_, i) => i % 2 === 1))).toBe(
      136
    );
  });

  test('composites carried Sights after dark Room and Ending frames', async () => {
    const gameplay = await session();
    gameplay.carry(40);
    gameplay.teleport({ id: 5, kind: 'room' });
    const dark = planFrame(world, gameplay.snapshot, size);
    expect(dark.batches).toEqual([]);
    expect(dark.overlays[0]?.colour).toEqual(c64Colour(1)!);

    const ending = planFrame(
      world,
      {
        ...gameplay.snapshot,
        ending: { kind: 'escape', phase: 1 },
        escapePresentation: {
          colourPair: { line: 0, screen: 12 },
          points: [{ x: 80, y: 68 }]
        }
      },
      size
    );
    expect(ending.batches[0]?.mode).toBe('points');
    expect(ending.overlays).toHaveLength(1);
  });

  test('restores Sights visibility from saved carrying state without separate state', async () => {
    const content = sessionContent(world, bundle, undefined);
    const carried = await GameplaySession.create(content, openingPlayer());
    carried.carry(40);
    const restored = await GameplaySession.restore(
      content,
      undefined,
      carried.captureSaveSnapshot()
    );
    expect(planFrame(world, restored.snapshot, size).overlays).toHaveLength(1);

    const absent = await GameplaySession.create(content, openingPlayer());
    const absentRestored = await GameplaySession.restore(
      content,
      undefined,
      absent.captureSaveSnapshot()
    );
    expect(planFrame(world, absentRestored.snapshot, size).overlays).toEqual(
      []
    );
  });

  test('the clipped opening surface is ground, visible Ink, then Far Points', async () => {
    const frame = planFrame(world, (await session()).snapshot, size);

    expect(frame.clear).toEqual(ScenePalette.sky);
    expect(frame.batches.map(batch => batch.mode)).toEqual([
      'triangles',
      'lines',
      'points'
    ]);
    expect(frame.batches.map(batch => batch.colour)).toEqual([
      ScenePalette.ground,
      ScenePalette.whiteInk,
      ScenePalette.whiteInk
    ]);
    expect(frame.batches[0]?.vertices.length).toBe(12);
    expect(frame.lines).toBe(4);
    expect(frame.points).toBe(1);
    expect(frame.batches.at(-1)?.pointSize).toBe(1);
  });

  test('a lit Room clears to its solid Atari ST backdrop colour', async () => {
    const inside = await session();
    inside.teleport({ id: 3, kind: 'room' });

    const frame = planFrame(
      world,
      inside.snapshot,
      size,
      undefined,
      defaultSettings().presentation
    );

    expect(frame.clear).toEqual(
      atariSTColour(inside.snapshot.indoor!.foreground)!
    );
    expect(frame.batches.map(batch => batch.mode)).toEqual(['lines']);
    expect(frame.batches[0]?.colour).toEqual(ScenePalette.whiteInk);
    expect(frame.lines).toBeGreaterThan(0);
    expect(frame.points).toBe(0);
  });

  test('Authentic presentation retains the decoded C64 Room backdrop', async () => {
    const inside = await session();
    inside.teleport({ id: 3, kind: 'room' });

    const frame = planFrame(world, inside.snapshot, size);

    expect(frame.clear).toEqual(ScenePalette.blackInk);
    expect(frame.batches.map(batch => batch.mode)).toEqual([
      'triangles',
      'triangles',
      'lines'
    ]);
    expect(
      frame.batches[0]!.vertices.length + frame.batches[1]!.vertices.length
    ).toBe(320 * 6 * 2);
  });

  test('a dark Room clears black and submits no geometry at all', async () => {
    const inside = await session();
    inside.teleport({ id: 5, kind: 'room' });

    const frame = planFrame(world, inside.snapshot, size);

    expect(frame.clear).toEqual(ScenePalette.blackInk);
    expect(frame.batches).toEqual([]);
    expect(frame.lines).toBe(0);
    expect(frame.points).toBe(0);
  });

  test('the Escape shows its field alone, on the colour the sequence chose', async () => {
    const escaping = await session();
    const presented = {
      ...escaping.snapshot,
      ending: { kind: 'escape', phase: 1 } as const,
      escapePresentation: {
        colourPair: { line: 0, screen: 12 },
        points: [
          { x: 0, y: 0 },
          { x: 80, y: 68 },
          { x: 159, y: 135 }
        ]
      }
    };

    const frame = planFrame(world, presented, size);

    // The terminal loop draws points and nothing else: no world, no ground, no
    // Map Lines. The pair's second byte is what the screen is cleared to and
    // the first is what the points are drawn in.
    expect(frame.clear).toEqual(c64Colour(12)!);
    expect(frame.batches).toHaveLength(1);
    expect(frame.batches[0]?.mode).toBe('points');
    expect(frame.batches[0]?.colour).toEqual(c64Colour(0)!);
    expect(frame.lines).toBe(0);
    expect(frame.points).toBe(3);
    expect(frame.batches[0]?.pointSize).toBe(1);

    // Reference Viewport coordinates, scaled the way everything else is: the
    // centre of the field is the centre of the view.
    const centre = viewportCentre(size);
    const vertices = [...(frame.batches[0]?.vertices ?? [])];
    expect(vertices[2]).toBeCloseTo(centre.x, 5);
    expect(vertices[3]).toBeCloseTo(centre.y, 5);
    // And a logical column is two physical pixels, so the field is as wide as
    // the world view rather than half of it.
    const scale = viewportScale(size);
    expect((vertices[4] ?? 0) - (vertices[2] ?? 0)).toBeCloseTo(
      79 * ReferenceViewport.horizontalPixelScale * scale,
      5
    );
  });

  test('the Escape presents the same way under either Presentation Preset', async () => {
    const escaping = await session();
    const presented = {
      ...escaping.snapshot,
      ending: { kind: 'escape', phase: 255 } as const,
      escapePresentation: {
        colourPair: { line: 0, screen: 12 },
        points: [{ x: 40, y: 40 }]
      }
    };

    // The field is recovered behaviour, not an authored addition, so the
    // Enhanced preset's orrery has nothing to say about it (ADR 0025).
    const authentic = planFrame(world, presented, size);
    const enhanced = planFrame(
      world,
      presented,
      size,
      createTargOrrery(TARG_SYSTEM, defaultSettings().presentation.sky)
    );

    expect(enhanced.clear).toEqual(authentic.clear);
    expect(enhanced.sky).toBeUndefined();
    expect(enhanced.batches).toEqual(authentic.batches);
  });

  test('an Enhanced surface carries a Sky Frame before the unchanged scene batches', async () => {
    const orrery = createTargOrrery(
      TARG_SYSTEM,
      defaultSettings().presentation.sky
    );
    const frame = planFrame(world, (await session()).snapshot, size, orrery);

    expect(frame.sky?.batches.map(batch => batch.kind)).toEqual(['outerMoon']);
    expect(frame.sky).toBeDefined();
    expect(frame.clear).toEqual(frame.sky!.clear);
    expect(frame.batches.map(batch => batch.mode)).toEqual([
      'triangles',
      'lines',
      'points'
    ]);
  });

  test('positions the Orrery with presentation time without changing the Session Snapshot', async () => {
    const orrery = createTargOrrery(
      TARG_SYSTEM,
      defaultSettings().presentation.sky
    );
    const snapshot = (await session()).snapshot;

    expect(
      planFrame(world, snapshot, size, orrery).sky?.gradient
    ).toBeUndefined();
    expect(
      planFrame(world, snapshot, size, orrery, {
        ...defaultSettings().presentation,
        orreryElapsed: 9 * 60
      }).sky?.gradient
    ).toBeDefined();
    expect(snapshot.elapsed).toBe(0);
  });

  test('never carries the Enhanced sky into a Room', async () => {
    const inside = await session();
    inside.teleport({ id: 3, kind: 'room' });
    const orrery = createTargOrrery(
      TARG_SYSTEM,
      defaultSettings().presentation.sky
    );
    const frame = planFrame(
      world,
      inside.snapshot,
      size,
      orrery,
      defaultSettings().presentation
    );

    expect(frame.sky).toBeUndefined();
    expect(frame.clear).toEqual(
      atariSTColour(inside.snapshot.indoor!.foreground)!
    );
  });
});

test('a Lift Journey carries its recovered moving split and line colour into the frame plan', async () => {
  const snapshot = (await session()).snapshot;
  const frame = planFrame(
    world,
    {
      ...snapshot,
      liftJourney: {
        destination: { id: 1, kind: 'room' },
        direction: 'down',
        lineColour: 6,
        pitchHighByte: 5,
        position: 80,
        scene: 'surface',
        screenSplit: 130,
        stage: 10
      }
    },
    size
  );

  expect(frame.liftWipe).toEqual({ lineColour: c64Colour(6)!, split: 130 });
  expect(frame.batches.every(batch => batch.mode === 'triangles')).toBe(true);
  expect(frame.lines).toBe(0);
  expect(frame.points).toBe(0);
  const bar = frame.batches.find(
    batch => batch.mode === 'triangles' && batch.colour === c64Colour(6)
  );
  expect(bar).toBeDefined();
  const xs = Array.from(bar!.vertices).filter((_, index) => index % 2 === 0);
  const ys = Array.from(bar!.vertices).filter((_, index) => index % 2 === 1);
  const scale = viewportScale(size);
  const centre = viewportCentre(size);
  expect(new Set(xs)).toEqual(new Set([0, size.width]));
  expect(new Set(ys)).toEqual(
    new Set([
      centre.y - (ReferenceViewport.height * scale) / 2 + (130 - 50) * scale,
      size.height
    ])
  );
});

test('a Lift Journey uses Atari ST 9-bit RGB stage colours and Timer B split row when present', async () => {
  const snapshot = (await session()).snapshot;
  const frame = planFrame(
    world,
    {
      ...snapshot,
      liftJourney: {
        destination: { id: 1, kind: 'room' },
        direction: 'down',
        lineColour: 6,
        lineStColour: 0x3_20,
        pitchHighByte: 0x50,
        position: 80,
        scene: 'surface',
        screenSplit: 82,
        stage: 12,
        upperStColour: 0x1_11
      }
    },
    size
  );

  const stBrown = {
    blue: 0,
    green: Math.round((2 * 255) / 7),
    red: Math.round((3 * 255) / 7)
  };
  const stDarkGrey = {
    blue: Math.round(255 / 7),
    green: Math.round(255 / 7),
    red: Math.round(255 / 7)
  };
  expect(frame.clear).toEqual(stDarkGrey);
  expect(frame.liftWipe).toEqual({ lineColour: stBrown, split: 82 });
  const bar = frame.batches.find(
    batch => batch.mode === 'triangles' && batch.colour.red === stBrown.red
  );
  expect(bar).toBeDefined();
  const ys = Array.from(bar!.vertices).filter((_, index) => index % 2 === 1);
  const scale = viewportScale(size);
  const centre = viewportCentre(size);
  expect(new Set(ys)).toEqual(
    new Set([
      centre.y - (ReferenceViewport.height * scale) / 2 + 82 * scale,
      size.height
    ])
  );
});

test('the final ascent bar shrinks downward to reveal the surface above it', async () => {
  const snapshot = (await session()).snapshot;
  for (const position of [0, 66, 131]) {
    const frame = planFrame(
      world,
      {
        ...snapshot,
        liftJourney: {
          destination: { kind: 'surface' },
          direction: 'up',
          lineColour: 0,
          pitchHighByte: 2,
          position,
          scene: 'surface',
          screenSplit: position + 50,
          stage: 13,
          upperColour: 0
        }
      },
      size
    );
    const bar = frame.batches.at(-1)!;
    const ys = Array.from(bar.vertices).filter((_, index) => index % 2 === 1);
    const boundary =
      viewportCentre(size).y -
      (ReferenceViewport.height * viewportScale(size)) / 2 +
      position * viewportScale(size);
    expect(bar.colour).toEqual(c64Colour(0)!);
    expect(Math.min(...ys)).toBe(boundary);
    expect(Math.max(...ys)).toBe(size.height);
  }
});

describe('a Session Snapshot submitted to WebGL2', () => {
  test('submits fixed-screen Sights after every scene batch', async () => {
    const gameplay = await session();
    gameplay.carry(40);
    const rendered = fakeRenderer();

    rendered.renderer.render(planFrame(world, gameplay.snapshot, size));

    const draws = rendered.calls.filter(call => call.startsWith('draw:'));
    expect(draws.at(-2)).toBe('draw:0');
    expect(draws.at(-1)).toBe('draw:4');
  });

  test('compiles the sky program only when an Enhanced orrery is supplied', () => {
    const orrery = createTargOrrery(
      TARG_SYSTEM,
      defaultSettings().presentation.sky
    );
    const enhanced = fakeRenderer(orrery);

    expect(fakeRenderer().programs).toBe(1);
    expect(enhanced.programs).toBe(2);
    expect(
      enhanced.shaderSources.some(source =>
        source.includes('gl_PointSize = 2.0;')
      )
    ).toBeTrue();
  });

  test('surface commands clear, then draw ground, clipped Ink and Far Points', async () => {
    const { calls, renderer } = fakeRenderer();

    renderer.draw(world, (await session()).snapshot, size);

    expect(calls).toEqual([
      'viewport',
      'viewport-uniform',
      'line-width:1',
      'clear-colour',
      'clear',
      'ink',
      'buffer',
      'draw:4',
      'ink',
      'buffer',
      'draw:1',
      'ink',
      'scalar-uniform',
      'buffer',
      'draw:0'
    ]);
  });

  test('submits a one-pixel Authentic Far Point', async () => {
    const authentic = fakeRenderer();
    authentic.renderer.render(
      planFrame(world, (await session()).snapshot, size)
    );
    expect(authentic.uniforms).toContainEqual({
      name: 'pointSize',
      values: [1]
    });
  });

  test('a lit Room clears once and submits only its Ink', async () => {
    const inside = await session();
    inside.teleport({ id: 3, kind: 'room' });
    const { calls, renderer } = fakeRenderer();

    renderer.draw(world, inside.snapshot, size, defaultSettings().presentation);

    expect(calls.filter(call => call.startsWith('draw:'))).toEqual(['draw:1']);
  });

  test('a dark Room clears without submitting any geometry', async () => {
    const inside = await session();
    inside.teleport({ id: 5, kind: 'room' });
    const { calls, renderer } = fakeRenderer();

    renderer.draw(world, inside.snapshot, size);

    expect(calls).toEqual([
      'viewport',
      'viewport-uniform',
      'line-width:1',
      'clear-colour',
      'clear'
    ]);
  });

  test('an Enhanced surface blends its sky before the unchanged scene passes', async () => {
    const orrery = createTargOrrery(
      TARG_SYSTEM,
      defaultSettings().presentation.sky
    );
    const { calls, renderer } = fakeRenderer(orrery);

    renderer.draw(world, (await session()).snapshot, size);

    expect(
      calls.filter(call => call.startsWith('blend') || call.startsWith('draw'))
    ).toEqual([
      'blend:on',
      'blend-function',
      'draw:6',
      'blend:off',
      'draw:4',
      'draw:1',
      'draw:0'
    ]);
  });

  test('draws the world-aligned twilight gradient before blended sky bodies', async () => {
    const orrery = createTargOrrery(
      TARG_SYSTEM,
      defaultSettings().presentation.sky
    );
    const twilight = { ...(await session()).snapshot, elapsed: 540 };
    const planned = planFrame(world, twilight, size, orrery);
    const { calls, renderer, shaderSources, uniforms } = fakeRenderer(orrery);

    expect(planned.sky?.gradient).toBeDefined();
    renderer.draw(world, twilight, size);

    const drawsAndBlend = calls.filter(
      call => call.startsWith('blend') || call.startsWith('draw')
    );
    expect(drawsAndBlend[0]).toBe('draw:4');
    expect(drawsAndBlend.indexOf('draw:4')).toBeLessThan(
      drawsAndBlend.indexOf('blend:on')
    );
    expect(uniforms).toContainEqual({ name: 'gradientPass', values: [1] });
    expect(uniforms).toContainEqual({ name: 'gradientPass', values: [0] });
    expect(uniforms).toContainEqual({
      name: 'gradientUpInView',
      values: [
        planned.sky!.gradient!.upInView.x,
        planned.sky!.gradient!.upInView.y,
        planned.sky!.gradient!.upInView.z
      ]
    });
    expect(
      shaderSources.some(
        source =>
          source.includes('asin(clamp(dot(viewDirection, gradientUpInView)') &&
          source.includes('smoothstep(0.0, radians(30.0), elevation)')
      )
    ).toBeTrue();
  });

  test('does not submit a gradient outside twilight', async () => {
    const orrery = createTargOrrery(
      TARG_SYSTEM,
      defaultSettings().presentation.sky
    );
    const { renderer, uniforms } = fakeRenderer(orrery);

    renderer.draw(world, (await session()).snapshot, size);

    expect(
      uniforms.some(
        uniform => uniform.name === 'gradientPass' && uniform.values[0] === 1
      )
    ).toBeFalse();
  });

  test('submits the authored moon and star shader inputs', async () => {
    const orrery = createTargOrrery(
      TARG_SYSTEM,
      defaultSettings().presentation.sky
    );
    const opening = (await session()).snapshot;
    const expectedMoon = planFrame(world, opening, size, orrery).sky!
      .batches[0]!;
    const { renderer, uniforms } = fakeRenderer(orrery);

    renderer.draw(world, opening, size);

    expect(
      uniforms.filter(call =>
        ['litInk', 'darkInk', 'phaseCosine', 'phased', 'pointPass'].includes(
          call.name
        )
      )
    ).toEqual([
      {
        name: 'litInk',
        values: [0xb8 / 255, 0xc8 / 255, 0xd8 / 255]
      },
      {
        name: 'darkInk',
        values: [0x10 / 255, 0x18 / 255, 0x20 / 255]
      },
      { name: 'phaseCosine', values: [expectedMoon.phaseCosine] },
      { name: 'phased', values: [1] },
      { name: 'pointPass', values: [0] }
    ]);

    const night = {
      ...opening,
      elapsed: 720,
      player: { ...opening.player, heading: -Math.PI / 2 }
    };
    const nightRenderer = fakeRenderer(orrery);
    nightRenderer.renderer.draw(world, night, size);
    expect(
      nightRenderer.uniforms
        .filter(call => call.name === 'pointPass')
        .map(call => call.values[0])
    ).toContain(1);
  });
});
