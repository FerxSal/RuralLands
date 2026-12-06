import { DatePipe, DecimalPipe, PercentPipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { OfficerReviewApiService } from './officer-review-api.service';
import { AiReview, SuggestedStatus } from './review.model';

const SUGGESTION_LABELS: Record<SuggestedStatus, string> = {
  READY: 'Looks consistent',
  NEEDS_REVIEW: 'Needs careful review',
  REJECT: 'Looks invalid',
};

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  areaHectares: 'Area (ha)',
  cropType: 'Crop type',
  latitude: 'Latitude',
  longitude: 'Longitude',
  description: 'Description',
};

/**
 * What the AI extracted from the registration, its market-value estimate, flags and sources. It is a suggestion for the
 * officer: nothing here changes the property, and missing information is shown as missing (never filled in).
 */
@Component({
  selector: 'app-ai-review-panel',
  imports: [DatePipe, DecimalPipe, PercentPipe],
  templateUrl: './ai-review-panel.html',
  styleUrl: './officer-panels.scss',
})
export class AiReviewPanel {
  private readonly api = inject(OfficerReviewApiService);

  readonly propertyId = input.required<string>();
  readonly areaHectares = input.required<number>();

  private readonly latest = rxResource({
    params: () => this.propertyId(),
    stream: ({ params }) => this.api.latestReview(params),
  });
  private readonly fresh = signal<AiReview | null>(null);
  protected readonly running = signal(false);
  protected readonly runFailed = signal(false);

  /** The review just run, otherwise the latest stored one; `null` when there is none. */
  protected readonly review = computed(() => this.fresh() ?? (this.latest.hasValue() ? this.latest.value() : null));
  protected readonly loading = computed(() => this.latest.isLoading() && !this.fresh());
  protected readonly loadFailed = computed(() => this.latest.status() === 'error' && !this.fresh());

  /** Per-hectare price times the registered area. Only when the AI gave a (sourced) price. */
  protected readonly estimatedTotal = computed(() => {
    const amount = this.review()?.result?.marketRateEstimate.amountPerHectare;
    return amount == null ? null : amount * this.areaHectares();
  });

  protected suggestion(status: SuggestedStatus): string {
    return SUGGESTION_LABELS[status] ?? status;
  }

  protected fieldLabel(name: string): string {
    return FIELD_LABELS[name] ?? name;
  }

  protected run(): void {
    if (this.running()) return;
    this.running.set(true);
    this.runFailed.set(false);
    this.api.runReview(this.propertyId()).subscribe({
      next: (review) => {
        this.fresh.set(review);
        this.running.set(false);
      },
      error: () => {
        this.runFailed.set(true);
        this.running.set(false);
      },
    });
  }

  protected reload(): void {
    this.latest.reload();
  }
}
