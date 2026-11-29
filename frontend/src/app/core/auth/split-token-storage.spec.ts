import { SplitTokenStorage } from './split-token-storage';

describe('SplitTokenStorage', () => {
  let storage: SplitTokenStorage;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    storage = new SplitTokenStorage();
  });

  const blob = {
    authnResult: { access_token: 'ACCESS', id_token: 'ID', refresh_token: 'REFRESH' },
    authzData: 'ACCESS',
    userData: { sub: 'u1' },
    codeVerifier: 'VERIFIER',
    authStateControl: 'STATE',
    authNonce: 'NONCE',
    storageCodeFlowInProgress: true,
    authWellKnownEndPoints: { tokenEndpoint: 'https://idp.example/token', authorizationEndpoint: 'https://idp.example/auth' },
  };

  it('keeps tokens out of web storage entirely', () => {
    storage.write('0-config', JSON.stringify(blob));

    const everythingInWebStorage = JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage });
    for (const secret of ['ACCESS', 'REFRESH', '"ID"', 'u1']) {
      expect(everythingInWebStorage).not.toContain(secret);
    }
  });

  it('keeps the login-in-progress values across a page reload', () => {
    storage.write('0-config', JSON.stringify(blob));

    const afterReload = new SplitTokenStorage(); // new page load: memory is gone, sessionStorage survives
    const restored = JSON.parse(afterReload.read('0-config') ?? '{}');

    expect(restored).toEqual({
      codeVerifier: 'VERIFIER',
      authStateControl: 'STATE',
      authNonce: 'NONCE',
      storageCodeFlowInProgress: true,
      // The library exchanges the code on the callback page using endpoints it saved before the redirect.
      authWellKnownEndPoints: blob.authWellKnownEndPoints,
    });
    expect(restored.authnResult).toBeUndefined();
  });

  it('reads back the full object within the same page', () => {
    storage.write('0-config', JSON.stringify(blob));

    expect(JSON.parse(storage.read('0-config') ?? '{}')).toEqual(blob);
  });

  it('replaces rather than accumulates on every write', () => {
    storage.write('0-config', JSON.stringify(blob));
    storage.write('0-config', JSON.stringify({ authnResult: { access_token: 'NEW' } }));

    expect(JSON.parse(storage.read('0-config') ?? '{}')).toEqual({ authnResult: { access_token: 'NEW' } });
    expect(sessionStorage.length).toBe(0);
  });

  it('remove and clear wipe both stores', () => {
    storage.write('0-config', JSON.stringify(blob));
    storage.remove('0-config');
    expect(storage.read('0-config')).toBeNull();
    expect(sessionStorage.length).toBe(0);

    storage.write('0-config', JSON.stringify(blob));
    storage.clear();
    expect(storage.read('0-config')).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('returns null for unknown keys and ignores corrupt input', () => {
    expect(storage.read('nope')).toBeNull();
    storage.write('0-config', 'not json');
    storage.write('0-config', '[1,2]');
    expect(storage.read('0-config')).toBeNull();
  });
});
