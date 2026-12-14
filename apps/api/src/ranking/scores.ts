/**
 * Ranking formulas from PRD §9 (v1; tune with real data). Pure functions: the
 * modules that own the inputs gather them. Paid content never enters these.
 */

/** Accounts younger than this cast votes that weigh nothing (REP-04 v1). */
export const NEW_ACCOUNT_DAYS = 7;
export const MAX_VOTE_WEIGHT = 3;

export interface Voter {
  accountCreatedAt: Date;
  phoneVerified: boolean;
  /** Local reputation in the request's city (REP-01). */
  localReputation: number;
  /** Linked to the business or place being voted on (R2 linkage graph). */
  linkedToPlace: boolean;
}

/**
 * How much one "helpful" counts: 0 if the account is under 7 days old, has no
 * verified phone, or is linked to the place; otherwise
 * min(1 + log10(1 + local reputation), 3).
 */
export function voteWeight(voter: Voter, now = new Date()): number {
  if (!voter.phoneVerified || voter.linkedToPlace) return 0;
  const ageMs = now.getTime() - voter.accountCreatedAt.getTime();
  if (ageMs < NEW_ACCOUNT_DAYS * 86_400_000) return 0;
  return Math.min(1 + Math.log10(1 + Math.max(0, voter.localReputation)), MAX_VOTE_WEIGHT);
}

export interface SuggestionScoreInputs {
  /** The asker said it worked (ANS-05). */
  worked: boolean;
  /** The asker accepted it (ANS-05). */
  accepted: boolean;
  /** Confirmations of the place from people other than the suggester. */
  confirmationsFromOthers: number;
  /** Sum of the weights of its "helpful" votes. */
  voteWeights: number;
  /** The suggester's local reputation in the request's city. */
  suggesterReputation: number;
  reportsUpheld: number;
}

/**
 * 5 x worked + 3 x accepted + 2 x confirmations from others + vote weights
 * + 0.5 x log10(1 + suggester's reputation) - 4 x reports upheld.
 * Ties go to the newer suggestion: order by score, then id (UUID v7), descending.
 */
export function suggestionScore(inputs: SuggestionScoreInputs): number {
  return (
    5 * (inputs.worked ? 1 : 0) +
    3 * (inputs.accepted ? 1 : 0) +
    2 * inputs.confirmationsFromOthers +
    inputs.voteWeights +
    0.5 * Math.log10(1 + Math.max(0, inputs.suggesterReputation)) -
    4 * inputs.reportsUpheld
  );
}
