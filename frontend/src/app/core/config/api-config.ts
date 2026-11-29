import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';

/** Single place the API base URL is read; API services inject this instead of hardcoding URLs. */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => environment.apiBaseUrl,
});
