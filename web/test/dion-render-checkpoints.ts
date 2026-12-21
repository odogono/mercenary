import { prepareTourcraftFrame } from '../src/dion/tourcraftPresentation.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import {
  boardOpeningTaxi,
  frames,
  loadTestTourcraftContent,
  press,
  until
} from './dion-journey.ts';
import { taxiRide } from './tourcraft-journey.ts';

/// Fixed journeys for #672's before/after preservation check, captured before extraction, and
/// played on the TOURCRAFT session since D1's retirement (#1280).
export const dionRenderCheckpoints = async function* () {
  const content = await loadTestTourcraftContent();
  for (const spaceport of [false, true]) {
    const session = await TourcraftSession.create(content);
    for (const name of [
      'opening',
      'reveal',
      'boarding',
      'selection',
      'travel',
      'turn',
      'arrival',
      'exit',
      'night'
    ]) {
      if (name === 'reveal') {
        press(session, 'activate');
        session.advance(16 / 50);
      } else if (name === 'boarding') {
        boardOpeningTaxi(session);
      } else if (name === 'selection') {
        press(session, 'plus');
        if (spaceport) {
          press(session, 'plus');
        }
      } else if (name === 'travel') {
        press(session, 'star');
        frames(session, 111);
      } else if (name === 'turn') {
        frames(session);
      } else if (name === 'arrival') {
        until(
          session,
          () =>
            taxiRide(session).destination === 0 &&
            taxiRide(session).counter === 2
        );
      } else if (name === 'exit') {
        press(session, 'leave');
      } else if (name === 'night') {
        until(session, () => !session.snapshot.day);
      }
      session.drainSound();
      const [world, state] = session.frameInputs();
      const { planned, rgba } = prepareTourcraftFrame(session);
      yield {
        name: `${spaceport ? 'spaceport' : 'solicitor'}-${name}`,
        planned,
        rgba,
        state,
        world
      };
    }
  }
};
