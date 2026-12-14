/// NorthTalk's view of the live Damocles Gameplay Session. The session
/// owns these facts, including the credits promised for saving ERIS.
import type { DocumentMessageId } from '../display.ts';
import {
  OFFER_KEY_SLOT,
  credit,
  grantCarried,
  noiseWord,
  stepNoise,
  type GameplayState
} from '../gameplay.ts';
import type { SystemMessageId } from '../messages.ts';

export interface TalkGameplayState extends GameplayState {
  /// Zero until the player accepts. The balance changes only on payment.
  readonly assignmentCredits: number;
}

export interface DamoclesTalkSession {
  carriesSlot(slot: number): boolean;
  gameplay: TalkGameplayState;
  /// The session rechecks possession of the crystal before applying a page.
  grantWish(): void;
  landedBody(): number | null;
  locationTrigger(): number | null;
  messageText(id: DocumentMessageId | SystemMessageId): string;
  readonly noiseWords: Uint16Array;
}

export class DamoclesWorldPort {
  constructor(private readonly session: DamoclesTalkSession) {}

  acceptAssignment(credits: number): void {
    const { gameplay } = this.session;
    if (gameplay.assignmentCredits !== 0) {
      return;
    }
    this.session.gameplay = {
      ...gameplay,
      assignmentCredits: credits,
      carried: grantCarried(gameplay.carried, OFFER_KEY_SLOT)
    };
  }

  assignmentReward(): number {
    return this.session.gameplay.assignmentCredits;
  }

  carries(slot: number): boolean {
    return this.session.carriesSlot(slot);
  }

  locationTrigger(): number | null {
    return this.session.locationTrigger();
  }

  landedBody(): number | null {
    return this.session.landedBody();
  }

  startEncounter(): void {
    this.session.gameplay = { ...this.session.gameplay, encounter: 1 };
  }

  drawNoiseWord(): number {
    const { gameplay, noiseWords } = this.session;
    const word = noiseWord(gameplay, noiseWords);
    this.session.gameplay = stepNoise(gameplay);
    return word;
  }

  /// Talk Scripts name whole credits. Only the session keeps hundredths.
  credit(credits: number): void {
    this.add(credits * 100);
  }

  doubleBalance(): void {
    this.add(this.session.gameplay.balance);
  }

  private add(digits: number): void {
    const { gameplay } = this.session;
    this.session.gameplay = {
      ...gameplay,
      balance: credit(gameplay.balance, digits)
    };
  }

  zeroBalance(): void {
    this.session.gameplay = { ...this.session.gameplay, balance: 0 };
  }
}
