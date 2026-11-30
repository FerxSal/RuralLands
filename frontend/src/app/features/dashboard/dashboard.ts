import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { PropertyCard } from '../properties/property-card';
import { PropertyApiService } from '../properties/property-api.service';
import { Page, Property } from '../properties/property.model';

export const PAGE_SIZE = 12;
const MAX_PAGE_DIGITS = 6;

/**
 * The URL is human-facing and one-based (`?page=2`); the backend is zero-based. The only place that converts is
 * `requestPage` below. Anything that is not a plain positive integer means page 1.
 */
export function parsePageParam(raw: string | null | undefined): number {
  if (raw == null || !new RegExp(`^\\d{1,${MAX_PAGE_DIGITS}}$`).test(raw)) {
    return 1;
  }
  return Math.max(1, Number(raw));
}

/** Page 1 is the clean URL (no parameter); every other page is `?page=n`. */
export function canonicalPageParam(page: number): string | undefined {
  return page > 1 ? String(page) : undefined;
}

function registeredTitle(state: Record<string, unknown> | undefined): string | null {
  const title = state?.['registered'];
  return typeof title === 'string' && title.trim() !== '' ? title : null;
}

export type ErrorKind = 'network' | 'server' | 'forbidden' | 'session' | 'unexpected';

interface ErrorView {
  kind: ErrorKind;
  message: string;
  retryable: boolean;
}

type View =
  | { kind: 'loading' }
  | { kind: 'error'; error: ErrorView }
  | { kind: 'empty' }
  | { kind: 'data'; page: Page<Property> };

const ERRORS: Record<ErrorKind, ErrorView> = {
  network: {
    kind: 'network',
    message: "We can't reach the server. Check your connection and try again.",
    retryable: true,
  },
  server: {
    kind: 'server',
    message: 'The server ran into a problem while loading properties. Please try again.',
    retryable: true,
  },
  forbidden: {
    kind: 'forbidden',
    message:
      "Your account doesn't have access to the property registry. Contact an administrator if you think this is a mistake.",
    retryable: false,
  },
  session: {
    kind: 'session',
    message: "Your session has ended. You'll be asked to sign in again.",
    retryable: false,
  },
  unexpected: {
    kind: 'unexpected',
    message: 'Something went wrong while loading properties.',
    retryable: false,
  },
};

/**
 * What kind of failure is this? Reads the HTTP status of the error that the API layer raised: `apiErrorInterceptor` throws a
 * plain `{status, ...}` object, which Angular's resource wraps in an `Error` whose `cause` is that object.
 */
export function classifyError(error: unknown): ErrorKind {
  const source = error instanceof Error && error.cause !== undefined ? error.cause : error;
  const status = (source as { status?: unknown } | null)?.status;
  if (typeof status !== 'number') return 'unexpected';
  if (status === 0) return 'network';
  if (status === 401) return 'session'; // the HTTP interceptors already refresh or sign in again
  if (status === 403) return 'forbidden';
  if (status >= 500) return 'server';
  return 'unexpected';
}

/**
 * Property dashboard. Which properties come back is decided by the backend from the token (landowner: own, officer: all).
 * The role is read here only to word the page; it is not a security check.
 */
@Component({
  selector: 'app-dashboard',
  imports: [PropertyCard, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private readonly api = inject(PropertyApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** `?page=` from the URL, bound by the router (`withComponentInputBinding`). One-based. */
  readonly page = input<string | undefined>(undefined);

  protected readonly skeletons = [0, 1, 2, 3, 4, 5];

  /**
   * Title of a property that was just registered, handed over by the registration page through the router's navigation
   * state. Read once when the page opens, so a reload does not show it again.
   */
  protected readonly notice = signal<string | null>(registeredTitle(this.router.currentNavigation()?.extras.state));

  private readonly requestedPage = computed(() => parsePageParam(this.page()));

  private readonly properties = rxResource({
    params: () => this.requestedPage(),
    // The one place the one-based URL page becomes the backend's zero-based index.
    stream: ({ params: urlPage }) => this.api.list({ page: urlPage - 1, size: PAGE_SIZE }),
  });

  /** Officer wording wins for anyone holding OFFICER, mirroring the backend (which returns everything to them). */
  protected readonly isOfficer = computed(() => this.auth.roles().includes('OFFICER'));
  protected readonly isLandowner = computed(() => this.auth.roles().includes('LANDOWNER'));

  protected readonly title = computed(() =>
    this.isOfficer() ? 'All properties' : this.isLandowner() ? 'My properties' : 'Properties',
  );
  protected readonly description = computed(() =>
    this.isOfficer()
      ? 'Every registered property, newest first.'
      : this.isLandowner()
        ? 'The properties you have registered, newest first.'
        : '',
  );
  protected readonly emptyMessage = computed(() =>
    this.isOfficer()
      ? 'No properties have been registered yet.'
      : this.isLandowner()
        ? "You haven't registered any properties yet."
        : 'There are no properties to show.',
  );

  private readonly loaded = computed(() => (this.properties.hasValue() ? this.properties.value() : undefined));

  /**
   * The page that can actually be shown: the requested one, pulled back to the last page that exists once the server has
   * told us how many there are (dataset shrank, or the URL was out of range). Never below 1, so never "page 1 of 0".
   */
  protected readonly pageNumber = computed(() => {
    const requested = this.requestedPage();
    const loaded = this.loaded();
    return loaded ? Math.min(requested, Math.max(1, loaded.totalPages)) : requested;
  });

  protected readonly view = computed<View>(() => {
    if (this.properties.status() === 'error') {
      return { kind: 'error', error: ERRORS[classifyError(this.properties.error())] };
    }
    const loaded = this.loaded();
    // While the URL is being corrected there is nothing valid to show yet.
    if (!loaded || this.pageNumber() !== this.requestedPage()) {
      return { kind: 'loading' };
    }
    return loaded.totalElements === 0 ? { kind: 'empty' } : { kind: 'data', page: loaded };
  });

  protected readonly total = computed(() => this.loaded()?.totalElements ?? null);

  constructor() {
    // Keeps the URL canonical: invalid values and out-of-range pages are replaced (not pushed), once. After the
    // replacement the URL already matches, so this cannot loop.
    effect(() => {
      const target = this.pageNumber();
      if (this.page() !== canonicalPageParam(target)) {
        untracked(() => void this.navigateToPage(target, true));
      }
    });
  }

  protected dismissNotice(): void {
    this.notice.set(null);
  }

  protected goTo(page: number): void {
    void this.navigateToPage(page, false);
  }

  protected retry(): void {
    this.properties.reload();
  }

  private navigateToPage(page: number, replaceUrl: boolean): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: canonicalPageParam(page) ?? null },
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }
}
