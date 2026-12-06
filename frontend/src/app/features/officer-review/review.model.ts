/** Mirrors the backend's `ReviewResponse` / `ReviewResult` (package `review`). The AI only suggests; it never decides. */
export type SuggestedStatus = 'READY' | 'NEEDS_REVIEW' | 'REJECT';

export interface ExtractedField {
  name: string;
  /** `null` when the model could not find it: shown as missing, never guessed. */
  value: string | null;
  /** 0..1 */
  confidence: number;
}

export interface MarketRateEstimate {
  /** Per hectare. `null` when no cited source supports a price. */
  amountPerHectare: number | null;
  currency: string | null;
  confidence: number;
}

export interface ReviewResult {
  suggestedStatus: SuggestedStatus;
  extractedFields: ExtractedField[];
  marketRateEstimate: MarketRateEstimate;
  flags: string[];
  sources: { title: string; reference: string }[];
  uncertainty: string;
  warnings: string[];
}

export interface AiReview {
  id: string;
  propertyId: string;
  modelName: string;
  promptVersion: string;
  suggestedStatus: SuggestedStatus;
  /** `null` when no valid model output was obtained (then `warnings` says why). */
  result: ReviewResult | null;
  warnings: string[];
  attempts: number;
  createdAt: string;
}

/** The officer's three choices (backend `DecisionType`). */
export type DecisionType = 'APPROVED' | 'REJECTED' | 'CORRECTIONS_REQUESTED';

export interface Decision {
  id: string;
  propertyId: string;
  decision: DecisionType;
  /** The officer's evidence. */
  comment: string | null;
  officerId: string;
  decidedAt: string;
  aiReviewId: string | null;
  aiSuggestedStatus: SuggestedStatus | null;
}

export interface DecisionRequest {
  decision: DecisionType;
  comment: string | null;
}

/** Same bounds as the backend (`DecisionRequest`). */
export const MIN_EVIDENCE = 10;
export const MAX_EVIDENCE = 2000;
