// Google sign-in (Google Identity Services). Same approach as Farm Ledger/RUVO.
// The app asks only for "drive.file": it can see only the spreadsheet it creates
// itself. Nothing else in your Drive is visible to it.

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();

const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file';
const SCOPES = `${DRIVE_FILE} openid email profile`;

const TOKEN_KEY = 'portfolio.token';
const USER_KEY = 'portfolio.user';

export function missingConfig() {
  return CLIENT_ID ? [] : ['VITE_GOOGLE_CLIENT_ID'];
}

let scriptPromise = null;
function loadGsi() {
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = 'https://accounts.google.com/gsi/client';
      el.async = true;
      el.onload = resolve;
      el.onerror = () => {
        scriptPromise = null;
        reject(new Error('Could not reach Google. Check your internet connection.'));
      };
      document.head.appendChild(el);
    });
  }
  return scriptPromise;
}

// ---- Access token -------------------------------------------------------

let token = null;
let tokenExpiry = 0;

(function restoreToken() {
  try {
    const saved = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
    if (saved && saved.expiry > Date.now()) {
      token = saved.token;
      tokenExpiry = saved.expiry;
    }
  } catch {
    /* ignore */
  }
})();

export function hasValidToken() {
  return Boolean(token) && Date.now() < tokenExpiry;
}

export class NeedsSignIn extends Error {
  constructor() {
    super('Your Google sign-in has expired. Tap Sign in to continue.');
    this.name = 'NeedsSignIn';
    this.needsSignIn = true;
  }
}

export function getToken() {
  if (!hasValidToken()) throw new NeedsSignIn();
  return token;
}

export function getSavedUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
}

// ---- Getting a new token ---------------------------------------------------

let tokenClient = null;
let waiting = null;
let inflight = null;
const renewListeners = new Set();

function errorText(err) {
  return err?.type === 'popup_closed'
    ? 'The Google window was closed before sign-in finished.'
    : err?.type === 'popup_failed_to_open'
      ? 'Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.'
      : 'Google sign-in did not finish. Try again.';
}

async function getTokenClient() {
  if (tokenClient) return tokenClient;
  await loadGsi();
  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: SCOPES,
    login_hint: getSavedUser()?.email,
    callback: (response) => waiting?.resolve(response),
    error_callback: (err) => waiting?.reject(new Error(errorText(err))),
  });
  return tokenClient;
}

export function prepareSignIn() {
  if (!missingConfig().length && navigator.onLine) getTokenClient().catch(() => {});
}

function storeToken(response) {
  if (response.error) {
    throw new Error(
      response.error === 'access_denied'
        ? 'Access was not allowed. The app needs permission to create and use its own spreadsheet.'
        : response.error_description || response.error,
    );
  }
  if (!window.google.accounts.oauth2.hasGrantedAllScopes(response, DRIVE_FILE)) {
    throw new Error('The Google Drive permission was not ticked. Sign in again and tick that box.');
  }
  token = response.access_token;
  tokenExpiry = Date.now() + (Number(response.expires_in) - 60) * 1000;
  localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, expiry: tokenExpiry }));
}

function requestToken(client) {
  if (!inflight) {
    inflight = new Promise((resolve, reject) => {
      waiting = { resolve, reject };
      setTimeout(() => reject(new Error('Google sign-in did not finish. Try again.')), 120000);
      client.requestAccessToken({ prompt: '' });
    })
      .then(storeToken)
      .finally(() => {
        inflight = null;
        waiting = null;
      });
  }
  return inflight;
}

// Must be called from a button click.
export async function signIn() {
  const saved = getSavedUser();
  await requestToken(await getTokenClient());
  renewListeners.forEach((fn) => fn());

  const info = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  }).then((r) => (r.ok ? r.json() : {}));
  const user = {
    email: info.email || saved?.email || '',
    name: info.given_name || info.name || (info.email || '').split('@')[0] || 'Me',
  };
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  return user;
}

export function onTokenRenewed(fn) {
  renewListeners.add(fn);
  return () => renewListeners.delete(fn);
}

// When the sign-in has run out (or is about to), the next tap on any button
// quietly renews it, so the Sign in button is rarely needed.
const RENEW_BEFORE_MS = 5 * 60 * 1000;
export function renewOnTap() {
  const onTap = (e) => {
    if (!e.target.closest?.('button, a, [role="button"]')) return;
    if (inflight || !tokenClient || !getSavedUser() || !navigator.onLine) return;
    if (token && Date.now() < tokenExpiry - RENEW_BEFORE_MS) return;
    requestToken(tokenClient).then(
      () => renewListeners.forEach((fn) => fn()),
      () => {},
    );
  };
  document.addEventListener('click', onTap, true);
  return () => document.removeEventListener('click', onTap, true);
}

export function signOut() {
  if (token && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(token, () => {});
  token = null;
  tokenExpiry = 0;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}
