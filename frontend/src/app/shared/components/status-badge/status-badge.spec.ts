import { TestBed } from '@angular/core/testing';
import { PropertyStatus } from '../../../features/properties/property.model';
import { StatusBadge } from './status-badge';

describe('StatusBadge', () => {
  function render(status: string): HTMLElement {
    const fixture = TestBed.createComponent(StatusBadge);
    fixture.componentRef.setInput('status', status as PropertyStatus);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.badge');
  }

  it.each([
    ['SUBMITTED', 'Submitted', 'badge--submitted'],
    ['APPROVED', 'Approved', 'badge--approved'],
    ['REJECTED', 'Rejected', 'badge--rejected'],
  ])('shows %s as the text "%s" (not colour alone)', (status, label, cssClass) => {
    const badge = render(status);

    expect(badge.textContent?.trim()).toBe(label);
    expect(badge.classList).toContain(cssClass);
  });

  it('shows an unknown future status as received, in neutral style', () => {
    const badge = render('ARCHIVED');

    expect(badge.textContent?.trim()).toBe('ARCHIVED');
    expect(badge.classList).toContain('badge--unknown');
  });
});
