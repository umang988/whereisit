import { suggestionScore, type Voter, voteWeight } from './scores';

const now = new Date('2026-12-14T12:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

const voter = (change: Partial<Voter> = {}): Voter => ({
  accountCreatedAt: daysAgo(30),
  phoneVerified: true,
  localReputation: 0,
  linkedToPlace: false,
  ...change,
});

describe('voteWeight (PRD §9)', () => {
  it('counts 1 for an established, verified account with no reputation yet', () => {
    expect(voteWeight(voter(), now)).toBe(1);
  });

  it.each([
    ['under 7 days old', { accountCreatedAt: daysAgo(6.9) }],
    ['without a verified phone', { phoneVerified: false }],
    ['linked to the place', { linkedToPlace: true }],
  ])('weighs nothing from an account %s', (_, change) => {
    expect(voteWeight(voter(change), now)).toBe(0);
  });

  it('counts from the 7th day', () => {
    expect(voteWeight(voter({ accountCreatedAt: daysAgo(7) }), now)).toBe(1);
  });

  it('grows with local reputation, up to 3', () => {
    expect(voteWeight(voter({ localReputation: 9 }), now)).toBeCloseTo(2);
    expect(voteWeight(voter({ localReputation: 99 }), now)).toBeCloseTo(3);
    expect(voteWeight(voter({ localReputation: 100_000 }), now)).toBe(3);
  });

  it('treats negative reputation as none', () => {
    expect(voteWeight(voter({ localReputation: -50 }), now)).toBe(1);
  });
});

describe('suggestionScore (PRD §9)', () => {
  const nothing = {
    worked: false,
    accepted: false,
    confirmationsFromOthers: 0,
    voteWeights: 0,
    suggesterReputation: 0,
    reportsUpheld: 0,
  };

  it('is 0 for a new suggestion from someone without reputation', () => {
    expect(suggestionScore(nothing)).toBe(0);
  });

  it('weighs outcomes far above votes', () => {
    expect(suggestionScore({ ...nothing, worked: true })).toBe(5);
    expect(suggestionScore({ ...nothing, accepted: true })).toBe(3);
    expect(suggestionScore({ ...nothing, confirmationsFromOthers: 2 })).toBe(4);
    expect(suggestionScore({ ...nothing, voteWeights: 2.5 })).toBe(2.5);
  });

  it('adds a little for the suggester’s reputation and takes 4 per upheld report', () => {
    expect(suggestionScore({ ...nothing, suggesterReputation: 99 })).toBeCloseTo(1);
    expect(suggestionScore({ ...nothing, voteWeights: 3, reportsUpheld: 1 })).toBe(-1);
  });
});
