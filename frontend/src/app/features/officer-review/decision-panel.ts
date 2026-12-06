import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { PropertyStatus } from '../properties/property.model';
import { OfficerReviewApiService } from './officer-review-api.service';
import { DecisionType, MAX_EVIDENCE, MIN_EVIDENCE } from './review.model';

const LABELS: Record<DecisionType, string> = {
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CORRECTIONS_REQUESTED: 'Corrections requested',
};

/**
 * The officer's decision: evidence plus one of three flags. Evidence is required for rejecting or requesting corrections
 * (same rule as the API). Approved and rejected properties are closed, so the form is not offered for them.
 */
@Component({
  selector: 'app-decision-panel',
  imports: [DatePipe, ReactiveFormsModule],
  templateUrl: './decision-panel.html',
  styleUrl: './officer-panels.scss',
})
export class DecisionPanel {
  private readonly api = inject(OfficerReviewApiService);

  readonly propertyId = input.required<string>();
  readonly status = input.required<PropertyStatus>();
  /** Emits after a decision was recorded so the page can reload the property. */
  readonly decided = output<DecisionType>();

  protected readonly evidence = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(MAX_EVIDENCE)],
  });
  protected readonly max = MAX_EVIDENCE;
  protected readonly min = MIN_EVIDENCE;
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly needsEvidence = signal(false);
  /** Rejecting is consequential: it asks for a second click before anything is sent. */
  protected readonly confirmingReject = signal(false);

  protected readonly open = computed(() => this.status() === 'SUBMITTED' || this.status() === 'CORRECTIONS_REQUESTED');

  protected readonly history = rxResource({
    params: () => this.propertyId(),
    stream: ({ params }) => this.api.history(params),
  });

  protected label(d: DecisionType): string {
    return LABELS[d] ?? d;
  }

  protected askRejectConfirmation(): void {
    if (!this.validEvidence('REJECTED')) return;
    this.confirmingReject.set(true);
  }

  protected cancelReject(): void {
    this.confirmingReject.set(false);
  }

  private validEvidence(decision: DecisionType): boolean {
    const ok = !this.evidence.invalid && (decision === 'APPROVED' || this.evidence.value.trim().length >= MIN_EVIDENCE);
    this.needsEvidence.set(!ok);
    if (!ok) this.evidence.markAsTouched();
    return ok;
  }

  protected submit(decision: DecisionType): void {
    this.confirmingReject.set(false);
    if (this.submitting()) return;
    const text = this.evidence.value.trim();
    if (!this.validEvidence(decision)) return;
    this.submitting.set(true);
    this.error.set(null);
    this.api.decide(this.propertyId(), { decision, comment: text === '' ? null : text }).subscribe({
      next: () => {
        this.submitting.set(false);
        this.evidence.reset('');
        this.history.reload();
        this.decided.emit(decision);
      },
      error: (e: unknown) => {
        this.submitting.set(false);
        this.error.set(messageFor((e as { status?: number } | null)?.status));
      },
    });
  }
}

function messageFor(status: number | undefined): string {
  switch (status) {
    case 400:
      return 'The decision was not accepted. Check the evidence and try again.';
    case 403:
      return 'You cannot decide this property (for example, one you registered yourself).';
    case 409:
      return 'This property was already approved or rejected. Reload to see the latest state.';
    case 0:
      return "We can't reach the server. Check your connection and try again.";
    default:
      return 'The decision could not be saved. Please try again.';
  }
}
