import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PropertyStatus } from '../properties/property.model';
import { DecisionPanel } from './decision-panel';

const ID = '7f1c0d9e-0000-4000-8000-000000000001';

async function setup(status: PropertyStatus = 'SUBMITTED') {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(DecisionPanel);
  fixture.componentRef.setInput('propertyId', ID);
  fixture.componentRef.setInput('status', status);
  fixture.detectChanges();
  const backend = TestBed.inject(HttpTestingController);
  backend.expectOne(`/api/properties/${ID}/decisions`).flush([]);
  const decided = vi.fn();
  fixture.componentInstance.decided.subscribe(decided);
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
  const type = (text: string) => {
    const area = el.querySelector('textarea') as HTMLTextAreaElement;
    area.value = text;
    area.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const click = (label: string) => {
    button(label).click();
    fixture.detectChanges();
  };
  // After a decision the history is fetched again (asynchronously).
  const flushHistory = async () => {
    await new Promise((r) => setTimeout(r, 0));
    backend.match({ method: 'GET', url: `/api/properties/${ID}/decisions` }).forEach((r) => r.flush([]));
  };
  return { fixture, backend, el, button, type, click, decided, flushHistory };
}

describe('DecisionPanel', () => {
  it('approves without evidence', async () => {
    const t = await setup();
    t.click('Approve');

    const req = t.backend.expectOne(`/api/properties/${ID}/decisions`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ decision: 'APPROVED', comment: null });
    req.flush({});
    await t.flushHistory();
    expect(t.decided).toHaveBeenCalledWith('APPROVED');
  });

  it('refuses to request corrections without enough evidence, and sends nothing', async () => {
    const t = await setup();
    t.type('short');
    t.click('Request corrections');

    t.backend.expectNone(`/api/properties/${ID}/decisions`);
    expect(t.el.textContent).toContain('Add at least 10 characters');
  });

  it('sends the trimmed evidence with a corrections request', async () => {
    const t = await setup();
    t.type('  Please upload a clearer photo  ');
    t.click('Request corrections');

    const req = t.backend.expectOne(`/api/properties/${ID}/decisions`);
    expect(req.request.body).toEqual({ decision: 'CORRECTIONS_REQUESTED', comment: 'Please upload a clearer photo' });
    req.flush({});
    await t.flushHistory();
  });

  it('asks for confirmation before rejecting, and cancel sends nothing', async () => {
    const t = await setup();
    t.type('Boundaries do not match the cadastre');
    t.click('Reject');
    t.backend.expectNone(`/api/properties/${ID}/decisions`);

    t.click('Cancel');
    expect(t.el.querySelector('[role="alertdialog"]')).toBeNull();

    t.click('Reject');
    t.click('Yes, reject');
    const req = t.backend.expectOne(`/api/properties/${ID}/decisions`);
    expect(req.request.body.decision).toBe('REJECTED');
    req.flush({});
    await t.flushHistory();
  });

  it('shows a readable message on a 409 and does not announce a decision', async () => {
    const t = await setup();
    t.click('Approve');
    t.backend
      .expectOne(`/api/properties/${ID}/decisions`)
      .flush({ title: 'Conflict' }, { status: 409, statusText: 'Conflict' });
    t.fixture.detectChanges();

    expect(t.el.querySelector('[role="alert"]')?.textContent).toContain('already approved or rejected');
    expect(t.decided).not.toHaveBeenCalled();
  });

  it.each(['APPROVED', 'REJECTED'] as PropertyStatus[])('offers no form for a %s property', async (status) => {
    const t = await setup(status);

    expect(t.el.querySelector('textarea')).toBeNull();
    expect(t.el.textContent).toContain('closed');
  });
});
