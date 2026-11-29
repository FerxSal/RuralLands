import { Injectable } from '@angular/core';
import { AbstractSecurityStorage } from 'angular-auth-oidc-client';

/**
 * The library keeps everything for a config (tokens, user data and the PKCE/state values) in ONE JSON object.
 *
 * - Tokens and user data live only in memory: they are never written to localStorage/sessionStorage, so a script
 *   that can read web storage cannot lift them. The cost: a page reload starts a new sign-in (silent while the IdP
 *   session is alive).
 * - What a login in progress needs after the full-page redirect to the IdP goes to sessionStorage: the one-time PKCE/state
 *   values, and the IdP's endpoint URLs (public discovery metadata the library reads again when it exchanges the code,
 *   without re-fetching them). None of it is a credential: the code verifier is useless without the one-time code.
 *
 * If a library upgrade renames these keys the failure is safe (login fails on state/verifier mismatch, nothing leaks),
 * and the storage spec plus a real login catch it.
 */
const REDIRECT_SURVIVING_KEYS = [
  'codeVerifier',
  'authStateControl',
  'authNonce',
  'storageCodeFlowInProgress',
  'storageCustomParamsAuthRequest',
  'authWellKnownEndPoints',
] as const;

const SESSION_KEY_PREFIX = 'rurallands.oidc.login.';

@Injectable()
export class SplitTokenStorage implements AbstractSecurityStorage {
  private readonly memory = new Map<string, Record<string, unknown>>();

  read(key: string): string | null {
    const inMemory = this.memory.get(key) ?? {};
    const loginInProgress = this.readLoginInProgress(key);
    const merged = { ...inMemory, ...loginInProgress };
    return Object.keys(merged).length === 0 ? null : JSON.stringify(merged);
  }

  write(key: string, value: string): void {
    const parsed = this.parse(value);
    if (parsed === null) {
      return;
    }
    const transient: Record<string, unknown> = {};
    const sensitive: Record<string, unknown> = {};
    for (const [name, v] of Object.entries(parsed)) {
      if ((REDIRECT_SURVIVING_KEYS as readonly string[]).includes(name)) {
        transient[name] = v;
      } else {
        sensitive[name] = v;
      }
    }
    this.memory.set(key, sensitive);
    this.writeLoginInProgress(key, transient);
  }

  remove(key: string): void {
    this.memory.delete(key);
    this.session()?.removeItem(SESSION_KEY_PREFIX + key);
  }

  clear(): void {
    this.memory.clear();
    const session = this.session();
    if (session) {
      Object.keys(session)
        .filter((k) => k.startsWith(SESSION_KEY_PREFIX))
        .forEach((k) => session.removeItem(k));
    }
  }

  private readLoginInProgress(key: string): Record<string, unknown> {
    return this.parse(this.session()?.getItem(SESSION_KEY_PREFIX + key) ?? null) ?? {};
  }

  private writeLoginInProgress(key: string, transient: Record<string, unknown>): void {
    const session = this.session();
    if (!session) {
      return;
    }
    if (Object.keys(transient).length === 0) {
      session.removeItem(SESSION_KEY_PREFIX + key);
    } else {
      session.setItem(SESSION_KEY_PREFIX + key, JSON.stringify(transient));
    }
  }

  private parse(json: string | null): Record<string, unknown> | null {
    if (!json) {
      return null;
    }
    try {
      const value: unknown = JSON.parse(json);
      return value !== null && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }

  private session(): Storage | null {
    try {
      return typeof sessionStorage === 'undefined' ? null : sessionStorage;
    } catch {
      return null; // storage blocked by the browser: login cannot complete, but nothing leaks
    }
  }
}
