// Supabase Auth and PostgREST. Only public project keys belong in config.js.
const config = window.WORSHIP_CONFIG || {};
const url = (config.supabaseUrl || '').replace(/\/$/, '');
const key = config.supabaseAnonKey || '';
export const configured = Boolean(url && key);
const sessionKey = 'worship-web-session-v1';
let session = null;
try { session = JSON.parse(localStorage.getItem(sessionKey) || 'null'); } catch { /* invalid cache */ }
function store(value) {
  session = value;
  if (value) localStorage.setItem(sessionKey, JSON.stringify(value));
  else localStorage.removeItem(sessionKey);
}
async function request(path, options = {}, token = '') {
  const response = await fetch(url + path, { ...options, headers: {
    apikey: key, 'Content-Type': 'application/json',
    ...(token ? { Authorization: 'Bearer ' + token } : {}), ...options.headers
  }});
  const body = await response.text();
  let data; try { data = body ? JSON.parse(body) : null; } catch { data = null; }
  if (!response.ok) throw new Error(data?.msg || data?.message || data?.error_description || 'Request failed (' + response.status + ')');
  return data;
}
export async function initialise() {
  if (!configured) return null;
  const params = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  if (params.has('error_description') || query.has('error_description')) {
    const message = params.get('error_description') || query.get('error_description');
    history.replaceState(null, '', location.pathname);
    throw new Error(message || 'The sign-in link could not be verified.');
  }
  if (query.has('code')) {
    history.replaceState(null, '', location.pathname);
    throw new Error('This link uses a different sign-in flow. Request a new link from Worship Slides.');
  }
  if (params.has('access_token') && params.has('refresh_token')) {
    const token = params.get('access_token');
    // Remove credentials from the address bar before making network requests.
    history.replaceState(null, '', location.pathname);
    const user = await request('/auth/v1/user', {}, token);
    store({ access_token: token, refresh_token: params.get('refresh_token'),
      expires_at: Math.floor(Date.now()/1000) + Number(params.get('expires_in') || 3600), user });
  }
  return session?.user || null;
}
export const currentUser = () => session?.user || null;
async function accessToken() {
  if (!session) throw new Error('Sign in to sync.');
  if (session.expires_at < Date.now()/1000 + 60) {
    const fresh = await request('/auth/v1/token?grant_type=refresh_token', {
      method:'POST', body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    store({ ...fresh, expires_at: fresh.expires_at || Math.floor(Date.now()/1000) + fresh.expires_in });
  }
  return session.access_token;
}
export async function emailLink(email) {
  await request('/auth/v1/otp?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { method:'POST', body:JSON.stringify({
    email, create_user:true
  })});
}
export function googleLogin() {
  location.assign(url + '/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(location.origin + location.pathname));
}
export async function signOut() {
  try { if (session) await request('/auth/v1/logout', {method:'POST'}, await accessToken()); }
  finally { store(null); }
}
export async function readCloud() {
  const token = await accessToken();
  const rows = await request('/rest/v1/worship_libraries?select=revision,document&user_id=eq.' + encodeURIComponent(session.user.id), {}, token);
  return rows[0] || null;
}
export async function writeCloud(document, revision) {
  const token = await accessToken();
  const id = session.user.id;
  const headers = { Prefer:'return=representation' };
  const rows = revision === null
    ? await request('/rest/v1/worship_libraries', {method:'POST', headers, body:JSON.stringify({user_id:id, revision:1, document})}, token)
    : await request('/rest/v1/worship_libraries?user_id=eq.' + encodeURIComponent(id) + '&revision=eq.' + revision,
      {method:'PATCH', headers, body:JSON.stringify({revision:revision+1, document})}, token);
  if (!rows.length) throw new Error('Your library changed on another device. Back up this copy before loading the cloud copy.');
  return rows[0].revision;
}
