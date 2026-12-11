import { describe, expect, test } from 'bun:test';

import {
  NO_RIDE,
  TAXI_WAIT,
  changeCell,
  installBuses,
  openingFleet,
  servicePass,
  type DionBus,
  type DionBusService
} from '../src/dion/buses.ts';
import { loadTestTourcraftContent } from './dion-journey.ts';

// Rule-level acceptance from #642, independent of the implementation's route loop. METIS's
// taxi runs on the fleet engine as every other group's does (#1263); these are the numbers the
// single-taxi engine was held to.
const content = await loadTestTourcraftContent();
const METIS = 3;
const [gx, gz] = content.promotion.bodyPlacements
  .find(b => b.offset === 60)!
  .islands.find(i => i.group === METIS)!.origin;
const origin = [gx, gz] as const;

const taxi = (service: DionBusService): DionBus => service.buses[0]!;
/// METIS's arrival message `$51FCA`: its taxi's metadata high byte.
const ARRIVAL =
  content.islandServices.groups.get(METIS)!.taxis[0]!.metadata >>> 24;

/// One frame's Service Pass with the player in `playerCell`; the ride takes the taxi's control
/// when the player changes cell, as the session's `cellChanged` does.
const pass = (service: DionBusService, playerCell: number) => {
  const result = servicePass(content, service, playerCell, origin);
  const cell = taxi(result.service).cell;
  return {
    ...result,
    service:
      result.service.ride.passenger !== 0 && cell !== playerCell && cell !== 0
        ? changeCell(result.service)
        : result.service
  };
};

/// METIS's taxi at a route point, with its own pose in place of `$51BEE`'s.
const at = (
  routeIndex: number,
  cell: number,
  position: readonly [number, number, number],
  progress = 0
): DionBusService =>
  openingFleet(content, METIS, origin, {
    cell,
    position,
    progress,
    routeIndex,
    yaw: 0
  });

/// A passenger aboard METIS's taxi, waiting at the prison with the player in its cell.
const waiting = (destination: number, start: boolean): DionBusService => {
  const installed = installBuses(content, METIS, origin);
  return {
    ...installed,
    buses: installed.buses.map(b => ({
      ...b,
      cell: 0x62,
      position: [b.position[0], 0, b.position[2]] as const
    })),
    counter: TAXI_WAIT,
    height: 21,
    inCell: 0xff_ff,
    ride: { ...NO_RIDE, destination, passenger: 16, start }
  };
};

describe('METIS taxi service at eleven ticks per frame', () => {
  for (const [destination, frames, endpoint, turns] of [
    [0x60, 112, [0x09_df_80_80, 0, 0x04_30_80_00], [112]],
    [0x02, 507, [0x09_e1_80_00, 0, 0x04_2a_80_80], [112, 218, 370, 419, 507]]
  ] as const) {
    test(`reaches ${destination} after ${frames} frames, then descends for 22`, () => {
      let service = waiting(Number(destination), true);
      expect(taxi(service).heading).toBe(0x1_00);
      expect(taxi(service).position).toEqual([0x09_e1_80_00, 0, 0x04_30_7f_80]);
      expect(taxi(service).progress).toBe(0);
      expect(taxi(service).routeIndex).toBe(0);
      let playerCell = 0x62;
      const observed: number[] = [];
      service = pass(service, playerCell).service;
      for (let frame = 1; frame <= frames; frame += 1) {
        const previous = taxi(service).heading;
        playerCell = taxi(service).cell || playerCell;
        const result = pass(service, playerCell);
        service = result.service;
        if (taxi(service).heading !== previous) {
          observed.push(frame);
        }
        expect(result.message).toBe(frame === frames ? ARRIVAL : 0);
        // The rise's first height arms the lift-off (`$51E3E`).
        expect(result.liftOff).toBe(frame === 1);
        expect(result.descends).toBe(false);
      }
      expect(service.ride.destination).toBe(0);
      expect(taxi(service).position[0]).toBe(endpoint[0]);
      expect(taxi(service).position[2]).toBe(endpoint[2]);
      expect(service.counter).toBe(35);
      expect(observed).toEqual([...turns]);
      for (let frame = 1; frame <= 22; frame += 1) {
        const result = pass(service, taxi(service).cell);
        service = result.service;
        expect(service.counter === 2).toBe(frame === 22);
        // The first descent step arms the set-down (`$51E84`).
        expect(result.descends).toBe(frame === 1);
      }
      expect(taxi(service).position).toEqual(endpoint);
    });
    test(`selection ${destination} remains stationary without Start`, () => {
      let service = waiting(Number(destination), false);
      const position = taxi(service).position;
      for (let frame = 0; frame < 1200; frame += 1) {
        service = pass(service, taxi(service).cell).service;
      }
      expect(taxi(service).position).toEqual(position);
      expect(service.ride.destination).toBe(destination);
    });
  }
});

test('uses the returning occurrence of a repeated cell and batches empty circulation', () => {
  // Returning point 17 has nibble one, although outbound point 11 has zero.
  const returning = at(17, 0x14, [
    (gx + 4) * 65_536 + 32_768,
    25,
    (gz + 1) * 65_536 + 32_640
  ]);
  expect(taxi(returning).heading).toBe(512);
  const advanced = pass(returning, 0x62).service;
  expect(taxi(advanced).progress).toBe(16_384);
  const outbound = at(11, 0x14, [
    (gx + 4) * 65_536 + 32_768,
    25,
    (gz + 1) * 65_536 + 32_896
  ]);
  expect(taxi(outbound).heading).toBe(0);
  expect(taxi(pass(outbound, 0x62).service).progress).toBe(16_384);
  let service = advanced;
  let wrapped = false;
  for (let frame = 0; frame < 1000; frame += 1) {
    const old = taxi(service).routeIndex;
    service = pass(service, 0x62).service;
    if (old === 25 && taxi(service).routeIndex === 0) {
      wrapped = true;
      break;
    }
  }
  expect(wrapped).toBe(true);
});

test('negative taxi movement complements the positive word ($51FDC/$5200A)', () => {
  const start = installBuses(content, METIS, origin);
  const service: DionBusService = {
    ...start,
    buses: start.buses.map(b => ({ ...b, cell: 0x62 })),
    counter: 0,
    ride: { ...NO_RIDE, passenger: 16 }
  };
  expect(taxi(service).heading).toBe(256);
  const next = pass(service, 0x62).service;
  expect(taxi(next).position[0] - taxi(service).position[0]).toBe(-1025);
});
