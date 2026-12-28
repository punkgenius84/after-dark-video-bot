// Google sign-in for a desktop app: the browser comes back to a temporary address
// on this PC, with PKCE and a state check. One sign-in replaces the old four.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { auth as googleAuth } from '@googleapis/youtube';
import { paths, writeJsonFile } from './config.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('sign-in');
// force-ssl covers uploads, thumbnails and captions. The second reads your stats.
export const SCOPES = ['https://www.googleapis.com/auth/youtube.force-ssl', 'https://www.googleapis.com/auth/yt-analytics.readonly'];
const tokenFile = () => path.join(paths.config, 'tokens.json');

export const CLIENT_FILE = 'client_secret.json';
export function checkClient(data) {
  const client = data?.installed ?? data?.youtube;
  if (data?.web) throw new UserError('That Google file is for a "Web application". Make a "Desktop app" client instead and use its file.', 'no_client');
  if (client?.client_id && client.client_secret && !/YOUR_/.test(client.client_id)) return { id: client.client_id, secret: client.client_secret };
  throw new UserError('That isn\'t the client_secret file from Google. Press Download JSON on Google\'s page again.', 'no_client');
}

export function readClient() {
  const names = fs.existsSync(paths.config) ? fs.readdirSync(paths.config).filter((f) => /^client_secret.*\.json$/i.test(f) || f === 'credentials.json') : [];
  for (const name of names) {
    let data; try { data = JSON.parse(fs.readFileSync(path.join(paths.config, name), 'utf8')); } catch { throw new UserError(`config/${name} isn't valid JSON. Download it from Google again.`, 'no_client'); }
    if (data.web || (data.installed ?? data.youtube)?.client_id) return checkClient(data);
  }
  throw new UserError('YouTube isn\'t set up yet. Open Setup on the page and follow the YouTube steps.', 'no_client');
}

export function getAuth() {
  const client = readClient(); let tokens;
  try { tokens = JSON.parse(fs.readFileSync(tokenFile(), 'utf8')); } catch { throw new UserError('You aren\'t signed in to YouTube yet. Open Setup on the page and press Sign in.', 'not_signed_in'); }
  const auth = new googleAuth.OAuth2({ clientId: client.id, clientSecret: client.secret });
  auth.setCredentials(tokens);
  // Google sends a new short-lived token now and then, but the long-lived one only once.
  auth.on('tokens', (fresh) => { tokens = { ...tokens, ...fresh }; writeJsonFile(tokenFile(), tokens, 0o600); });
  return auth;
}
export const signedIn = () => { try { getAuth(); return true; } catch { return false; } };

// Which sign-in this is, as a mark that gives nothing away. Your numbers are kept under it and go with it.
export function whoIsIn() { try { const { credentials: c } = getAuth(); return c.refresh_token || c.access_token ? crypto.createHash('sha256').update(String(c.refresh_token ?? c.access_token)).digest('hex').slice(0, 20) : null; } catch { return null; } }

// Gives the permission back to Google, then deletes the sign-in from this PC. YouTube's rules ask for both.
export async function signOut({ auth } = {}) {
  let told = true; try { auth ??= getAuth(); const { refresh_token: a, access_token: b } = auth.credentials; if (a || b) await auth.revokeToken(a ?? b); } catch (error) { told = error.response?.status === 400; if (!told) log.warn(`Google wasn't told that you signed out: ${error.message}`); } // 400: Google already took it back
  for (const f of [tokenFile(), `${tokenFile()}.old`]) fs.rmSync(f, { force: true }); return { told };
}

export function openBrowser(url) {
  // The address goes to the program as one argument, not through cmd.exe, which would cut it at "&".
  const [program, args] = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const child = spawn(program, args, { stdio: 'ignore', detached: true }); child.on('error', () => {}); child.unref();
}

export async function signIn({ open = openBrowser, makeClient, timeoutMs = 300000 } = {}) {
  const client = readClient(); const state = crypto.randomBytes(24).toString('base64url');
  const verifier = crypto.randomBytes(48).toString('base64url'); const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  let settle; const answer = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const say = (code, text) => { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' }); res.end(text); };
    if (url.pathname !== '/callback') { say(404, 'Not found'); return; }
    const given = Buffer.from(url.searchParams.get('state') ?? ''); const mine = Buffer.from(state);
    // A wrong state is some other page knocking. Ignore it and keep waiting.
    if (given.length !== mine.length || !crypto.timingSafeEqual(given, mine)) { say(400, 'This sign-in did not start here.'); return; }
    if (url.searchParams.get('error')) { say(200, 'Sign-in was cancelled. You can close this tab.'); settle.reject(new UserError(`Google says: ${url.searchParams.get('error')}`, 'not_signed_in')); return; }
    say(200, 'Signed in. You can close this tab and go back to the agent.'); settle.resolve(url.searchParams.get('code'));
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const timer = setTimeout(() => settle.reject(new UserError('There was no sign-in within 5 minutes. Press Sign in again.', 'not_signed_in')), timeoutMs);
  try {
    const options = { clientId: client.id, clientSecret: client.secret, redirectUri: `http://127.0.0.1:${server.address().port}/callback` };
    const auth = makeClient ? makeClient(options) : new googleAuth.OAuth2(options);
    const url = auth.generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256' });
    log.info(`Opening Google in your browser. If nothing opens, paste this address there:\n${url}`);
    open(url);
    const code = await answer;
    const { tokens } = await auth.getToken({ code, codeVerifier: verifier });
    if (!tokens.refresh_token) throw new UserError('Google didn\'t send a lasting sign-in. Remove the app at myaccount.google.com/permissions and sign in again.', 'not_signed_in');
    const granted = (tokens.scope ?? '').split(' ');
    const missing = SCOPES.filter((s) => !granted.includes(s));
    if (missing.includes(SCOPES[0])) throw new UserError('The YouTube box wasn\'t ticked on Google\'s page, so uploads can\'t work. Press Sign in again and tick it.', 'not_signed_in');
    if (missing.length) log.warn('The analytics box wasn\'t ticked, so watch time won\'t show. Views and likes will.');
    writeJsonFile(tokenFile(), tokens, 0o600);
    log.ok('Signed in to YouTube.');
  } finally { clearTimeout(timer); server.close(); server.closeAllConnections?.(); }
}
