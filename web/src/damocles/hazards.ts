/// Damocles's Environmental Hazards (#1214, docs/research/damocles-environmental-hazards.md).
///
/// Every Body carries four environment bytes (`$00865C`): a sea flag, a day and a night
/// temperature, and a surface pressure. Each main-loop pass `$058F2C` turns them, with the day
/// selector and the player's height, into the temperature `$787E` and the pressure `$7880` the
/// Benson Panel's T and P gauges show. The evaluator `$0543FA` tests those against the
/// protective objects carried and arms a ten-second survival countdown, which `$050F0E` runs
/// outdoors and holds indoors, and which ends in the Damocles Death State.
///
/// Kept Damocles-local until Mercenary III's routine is shown to be the same (ADR 0096, 0097).

export interface BodyEnvironment {
  readonly dayTemperature: number;
  readonly nightTemperature: number;
  readonly sea: boolean;
  readonly surfacePressure: number;
}

export interface HazardRules {
  /// `$058F32`: the height word above which the pressure is 0.
  readonly altitudeCeiling: number;
  /// `$050F64`: VBLs from the alarm to the death.
  readonly countdownVbls: number;
  /// `$050F7C`: the death string is the warning code plus this.
  readonly deathStringOffset: number;
  /// `$058F44`: a pressure above this runs the emergency escape `$05581C`.
  readonly emergencyEscapePressure: number;
  /// `$0527CC` clamps each gauge to this many rows.
  readonly gaugeMax: number;
  readonly protectiveSlots: {
    readonly cold: readonly number[];
    readonly heat: readonly number[];
    readonly pressure: readonly number[];
    readonly universal: readonly number[];
  };
  readonly thresholds: {
    readonly coldMaxTemperature: number;
    readonly hotMinTemperature: number;
    readonly noAirMaxPressure: number;
  };
  readonly warningStrings: {
    readonly cold: number;
    readonly emergencyEscape: number;
    readonly hot: number;
    readonly noAir: number;
  };
}

export interface HazardEnvironment {
  /// By Body id, `body-0` to `body-29`. VOID and space have none, and read 0 and 0.
  readonly bodies: ReadonlyMap<string, BodyEnvironment>;
  readonly rules: HazardRules;
}

const fail = (path: string, expected: string): never => {
  throw new Error(
    `/payload/damocles/system.json: ${path} should be ${expected}`
  );
};
const record = (value: unknown, path: string): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : fail(path, 'a record');
const byte = (value: unknown, path: string): number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 0xff
    ? Number(value)
    : fail(path, 'a byte');
const count = (value: unknown, path: string): number =>
  Number.isInteger(value) && Number(value) > 0
    ? Number(value)
    : fail(path, 'a positive integer');
const slots = (value: unknown, path: string): readonly number[] =>
  Array.isArray(value) && value.length > 0
    ? value.map((slot, index) => byte(slot, `${path}[${index}]`))
    : fail(path, 'a list of slots');

/// The environment table and the evaluator's rules, from the Gamma System document's
/// `environment` and each Body's `environment`.
export const readHazardEnvironment = (value: unknown): HazardEnvironment => {
  const root = record(value, '$');
  const environment = record(root['environment'], 'environment');
  const thresholds = record(environment['thresholds'], 'thresholds');
  const protective = record(environment['protectiveSlots'], 'protectiveSlots');
  const warnings = record(environment['warningStrings'], 'warningStrings');
  const bodies = new Map<string, BodyEnvironment>();
  const list = root['bodies'];
  if (!Array.isArray(list)) {
    return fail('bodies', 'a list');
  }
  list.forEach((entry, index) => {
    const body = record(entry, `bodies[${index}]`);
    const source = byte(body['sourceIndex'], `bodies[${index}].sourceIndex`);
    const reading = record(body['environment'], `bodies[${index}].environment`);
    bodies.set(`body-${source}`, {
      dayTemperature: byte(reading['dayTemperature'], 'dayTemperature'),
      nightTemperature: byte(reading['nightTemperature'], 'nightTemperature'),
      sea:
        typeof reading['sea'] === 'boolean'
          ? reading['sea']
          : fail(`bodies[${index}].environment.sea`, 'a boolean'),
      surfacePressure: byte(reading['surfacePressure'], 'surfacePressure')
    });
  });
  return {
    bodies,
    rules: {
      altitudeCeiling: count(environment['altitudeCeiling'], 'altitudeCeiling'),
      countdownVbls: count(environment['countdownVbls'], 'countdownVbls'),
      deathStringOffset: count(
        environment['deathStringOffset'],
        'deathStringOffset'
      ),
      emergencyEscapePressure: count(
        environment['emergencyEscapePressure'],
        'emergencyEscapePressure'
      ),
      gaugeMax: count(environment['gaugeMax'], 'gaugeMax'),
      protectiveSlots: {
        cold: slots(protective['cold'], 'protectiveSlots.cold'),
        heat: slots(protective['heat'], 'protectiveSlots.heat'),
        pressure: slots(protective['pressure'], 'protectiveSlots.pressure'),
        universal: slots(protective['universal'], 'protectiveSlots.universal')
      },
      thresholds: {
        coldMaxTemperature: byte(
          thresholds['coldMaxTemperature'],
          'coldMaxTemperature'
        ),
        hotMinTemperature: byte(
          thresholds['hotMinTemperature'],
          'hotMinTemperature'
        ),
        noAirMaxPressure: byte(
          thresholds['noAirMaxPressure'],
          'noAirMaxPressure'
        )
      },
      warningStrings: {
        cold: byte(warnings['cold'], 'warningStrings.cold'),
        emergencyEscape: byte(
          warnings['emergencyEscape'],
          'warningStrings.emergencyEscape'
        ),
        hot: byte(warnings['hot'], 'warningStrings.hot'),
        noAir: byte(warnings['noAir'], 'warningStrings.noAir')
      }
    }
  };
};

export interface Reading {
  /// `$7880`.
  readonly pressure: number;
  /// `$787E`.
  readonly temperature: number;
}

/// `$058F2C`: the pressure falls off linearly with the height word `altHi`, the high word of
/// the player's Y `$7AB6`, and is 0 above the ceiling. `SUB.W` wraps, so a height word with its
/// top bit set (below the ground) reads more than the surface pressure would at 0, as the ST
/// does. The temperature is the day or night byte, whatever the height. No environment, as in
/// space or VOID, reads 0 and 0.
export const readingAt = (
  environment: BodyEnvironment | undefined,
  rules: HazardRules,
  height: number,
  day: boolean
): Reading => {
  if (environment === undefined) {
    return { pressure: 0, temperature: 0 };
  }
  const altHi = Math.floor(height / 0x1_00_00) & 0xff_ff;
  const below = (rules.altitudeCeiling - altHi) & 0xff_ff;
  const pressure =
    (below & 0x80_00) !== 0
      ? 0
      : ((environment.surfacePressure * below) >>> 8) & 0xff_ff;
  return {
    pressure,
    temperature: day ? environment.dayTemperature : environment.nightTemperature
  };
};

/// `$7A7C`: 0 for none, else the system string the warning presents.
export type Warning = number;

/// `$0543FA`'s tests, in their priority: the ACME UNIVERSAL protects from all; no air, then too
/// cold, then too hot, each countered by its own objects.
///
/// The ST's cold test is broken: carrying THERMAL UNDIES or the ELECTRIC FIRE branches back to
/// the pressure test (`$054434`, `$05443A`) and the 68000 loops there for ever. The port goes on
/// to the heat test instead, as #1209 asks, so a cold Body with one of them carried is safe
/// unless it is also too hot, which none is.
export const warningFor = (
  reading: Reading,
  rules: HazardRules,
  carries: (slot: number) => boolean
): Warning => {
  const any = (list: readonly number[]): boolean => list.some(carries);
  const { protectiveSlots: protect, thresholds, warningStrings } = rules;
  if (any(protect.universal)) {
    return 0;
  }
  if (
    reading.pressure <= thresholds.noAirMaxPressure &&
    !any(protect.pressure)
  ) {
    return warningStrings.noAir;
  }
  if (
    reading.temperature <= thresholds.coldMaxTemperature &&
    !any(protect.cold)
  ) {
    return warningStrings.cold;
  }
  if (
    reading.temperature >= thresholds.hotMinTemperature &&
    !any(protect.heat)
  ) {
    return warningStrings.hot;
  }
  return 0;
};

/// `$7A64`: `clear` (0), `armed` (2, a warning raised and held, as indoors), or `counting`
/// (`$8000`, the alarm sounding outdoors) with the VBLs since its latch `$7A66`.
export type HazardState =
  | { readonly kind: 'armed' }
  | { readonly kind: 'clear' }
  | { readonly kind: 'counting'; readonly vbls: number };

export const CLEAR: HazardState = { kind: 'clear' };

/// What one pass of `$050F0E` asks of the session.
export interface CountdownStep {
  /// `$04C16E`: the alarm starts, with the warning string.
  readonly alarm: boolean;
  /// The death string `$7A7C` + 26, then the Death State; null while the player lives.
  readonly death: number | null;
  /// `$04C1EE`: channel C goes quiet.
  readonly silence: boolean;
  readonly state: HazardState;
}

/// `$050F0E`, once a main-loop pass while `$7A64` is set. Indoors it holds the countdown at
/// `armed` and silences the alarm; outdoors an armed warning starts the alarm and a fresh
/// count, and a count that reaches `countdownVbls` kills.
export const countdown = (
  state: HazardState,
  warning: Warning,
  outdoors: boolean,
  rules: HazardRules
): CountdownStep => {
  const quiet = { alarm: false, death: null, silence: false };
  if (state.kind === 'clear') {
    return { ...quiet, state };
  }
  if (!outdoors) {
    return state.kind === 'armed'
      ? { ...quiet, state }
      : { ...quiet, silence: true, state: { kind: 'armed' } };
  }
  if (state.kind === 'armed') {
    return { ...quiet, alarm: true, state: { kind: 'counting', vbls: 0 } };
  }
  if (state.vbls < rules.countdownVbls) {
    return { ...quiet, state };
  }
  return {
    alarm: false,
    death: warning + rules.deathStringOffset,
    silence: true,
    state: CLEAR
  };
};

/// `$0527CC`, one VBL: a drawn gauge moves one row toward its reading, clamped to the gauge.
export const stepGauge = (
  drawn: number,
  reading: number,
  rules: HazardRules
): number => {
  const target = Math.min(reading, rules.gaugeMax);
  return drawn < target ? drawn + 1 : drawn > target ? drawn - 1 : drawn;
};
