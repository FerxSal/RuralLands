import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AiReviewPanel } from './ai-review-panel';
import { AiReview } from './review.model';

const ID = '7f1c0d9e-0000-4000-8000-000000000001';
const URL = `/api/properties/${ID}/reviews/latest`;

function review(overrides: Partial<AiReview['result'] & object> = {}): AiReview {
  return {
    id: 'r1',
    propertyId: ID,
    modelName: 'amazon.nova-lite-v1:0',
    promptVersion: 'property-review-v1',
    suggestedStatus: 'NEEDS_REVIEW',
    warnings: [],
    attempts: 1,
    createdAt: '2026-12-01T10:00:00Z',
    result: {
      suggestedStatus: 'NEEDS_REVIEW',
      extractedFields: [
        { name: 'cropType', value: 'Olive', confidence: 0.9 },
        { name: 'description', value: null, confidence: 0.1 },
      ],
      marketRateEstimate: { amountPerHectare: 8000, currency: 'EUR', confidence: 0.6 },
      flags: ['Area looks large for the crop'],
      sources: [{ title: 'INE 2025', reference: 'https://example.org/ine' }],
      uncertainty: 'No soil data.',
      warnings: [],
      ...overrides,
    },
  };
}

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(AiReviewPanel);
  fixture.componentRef.setInput('propertyId', ID);
  fixture.componentRef.setInput('areaHectares', 10);
  fixture.detectChanges();
  const backend = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const text = () => (el.textContent ?? '').replace(/\s+/g, ' ');
  const settle = async () => {
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
  };
  return { fixture, backend, el, text, settle };
}

describe('AiReviewPanel', () => {
  it('renders extraction, market value for the area, flags, sources and uncertainty; missing values stay missing', async () => {
    const t = setup();
    t.backend.expectOne(URL).flush(review());
    await t.settle();

    const text = t.text();
    expect(text).toContain('Needs careful review');
    expect(text).toContain('Olive');
    expect(text).toContain('Not found');
    expect(text).toContain('90%');
    expect(text).toContain('8,000 EUR / ha');
    expect(text).toContain('80,000 EUR'); // 8000 x 10 ha
    expect(text).toContain('Area looks large for the crop');
    expect(text).toContain('INE 2025');
    expect(text).toContain('No soil data.');
    expect(text).toContain('The decision is yours');
  });

  it('says so when there is no sourced price instead of showing a number', async () => {
    const t = setup();
    t.backend
      .expectOne(URL)
      .flush(review({ marketRateEstimate: { amountPerHectare: null, currency: null, confidence: 0 }, sources: [] }));
    await t.settle();

    expect(t.text()).toContain('No market value available');
    expect(t.text()).toContain('No sources cited');
  });

  it('shows warnings and a manual-review message when the AI gave no usable result', async () => {
    const t = setup();
    t.backend.expectOne(URL).flush({ ...review(), result: null, warnings: ['No valid AI output; manual review required.'] });
    await t.settle();

    expect(t.text()).toContain('No valid AI output');
    expect(t.text()).toContain('Review this property manually');
  });

  it('treats 404 as "not run yet" and runs a review on demand, once per click', async () => {
    const t = setup();
    t.backend.expectOne(URL).flush({}, { status: 404, statusText: 'Not Found' });
    await t.settle();
    expect(t.text()).toContain('No AI review has been run');

    const run = Array.from(t.el.querySelectorAll('button')).find((b) => b.textContent?.includes('Run AI review'))!;
    run.click();
    run.click();
    const req = t.backend.expectOne({ method: 'POST', url: `/api/properties/${ID}/reviews` });
    req.flush(review());
    await t.settle();

    expect(t.text()).toContain('Olive');
  });

  it('shows an error when running the review fails', async () => {
    const t = setup();
    t.backend.expectOne(URL).flush({}, { status: 404, statusText: 'Not Found' });
    await t.settle();
    (Array.from(t.el.querySelectorAll('button')).find((b) => b.textContent?.includes('Run AI review'))!).click();
    t.backend.expectOne({ method: 'POST', url: `/api/properties/${ID}/reviews` }).flush({}, { status: 500, statusText: 'x' });
    await t.settle();

    expect(t.el.querySelector('[role="alert"]')?.textContent).toContain('could not be run');
  });
});
