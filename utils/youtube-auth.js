// Google sign-in for a desktop app: the browser comes back to a temporary address
// on this PC, with PKCE and a state check. One sign-in replaces the old four.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { auth as googleAuth } from '@googleapis/youtube';
import { changeChannel, channels, fillIn, freshTokens, keepSignIn, mainChannel, nameOf, tokensOf, whoAmI } from './channels.js';
import { paths } from './config.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('sign-in');
// force-ssl covers uploads, thumbnails and captions. The second reads your stats.
export const SCOPES = ['https://www.googleapis.com/auth/youtube.force-ssl', 'https://www.googleapis.com/auth/yt-analytics.readonly'];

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
  throw new UserError('YouTube isn\'t connected yet. Open Setup and follow the YouTube steps.', 'no_client');
}

// The sign-in of one channel. Without a name for it, that's the main one.
export function getAuth(channel = mainChannel()) {
  const client = readClient(); let tokens = channel && tokensOf(channel);
  if (!tokens) throw new UserError('You aren\'t signed in to YouTube yet. Open Setup and press Sign in to YouTube.', 'not_signed_in');
  const auth = new googleAuth.OAuth2({ clientId: client.id, clientSecret: client.secret });
  auth.setCredentials(tokens);
  // Google sends a new short-lived token now and then, but the long-lived one only once.
  auth.on('tokens', (fresh) => { const before = tokens; tokens = { ...tokens, ...fresh }; freshTokens(channel.file, before, tokens); });
  return auth;
}
export const signedIn = () => { try { getAuth(); return true; } catch { return false; } };

// Google says so when a sign-in ran out, or when somebody took it back on Google's own page.
export const hasEnded = (error) => /invalid_grant/.test(`${error?.message} ${JSON.stringify(error?.response?.data ?? '')}`);
// The sign-in a video is sent with. When it has ended, the message says which channel it is.
export function tokenFor(auth, channel) {
  return async () => { try { return (await auth.getAccessToken()).token; } catch (error) { if (!channel || !hasEnded(error)) throw error; if (!channel.lostAt) changeChannel(channel.file, { lostAt: new Date().toISOString() }); throw new UserError(`The YouTube sign-in of ${nameOf(channel)} has ended. Sign in to it again in Setup, then start this once more.`, 'not_signed_in'); } };
}
// Asks YouTube which channel a sign-in is, for one from an older version. Quiet when it can't.
export async function learnChannels({ ask = whoAmI, fetchImpl } = {}) {
  for (const c of channels().filter((x) => !x.id)) try { const me = await ask(getAuth(c)); if (me) await fillIn(c.file, me, fetchImpl ? { fetchImpl } : {}); } catch (error) { log.warn(`YouTube didn't say which channel is signed in: ${error.message}`); }
  return channels();
}

export function openBrowser(url) {
  // The address goes to the program as one argument, not through cmd.exe, which would cut it at "&".
  const [program, args] = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const child = spawn(program, args, { stdio: 'ignore', detached: true }); child.on('error', () => {}); child.unref();
}

// "add" is for one more channel. Without it, this signs in again, or for the first time.
// It never takes the place of another channel: Google's page is where you pick, and what you
// picked there is looked up before anything is kept.
export async function signIn({ open = openBrowser, makeClient, timeoutMs = 300000, add = false, ask = whoAmI, fetchImpl } = {}) {
  if (add && channels().some((c) => !c.id)) throw new UserError('First sign in again to the channel you have. YouTube has to tell me its name before a second one can come in.', 'not_signed_in');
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
    const url = auth.generateAuthUrl({ access_type: 'offline', prompt: 'select_account consent', scope: SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256' });
    log.info(`Opening Google in your browser. If nothing opens, paste this address there:\n${url}`);
    open(url);
    const code = await answer;
    const { tokens } = await auth.getToken({ code, codeVerifier: verifier });
    if (!tokens.refresh_token) throw new UserError('Google didn\'t send a lasting sign-in. Remove the app at myaccount.google.com/permissions and sign in again.', 'not_signed_in');
    const granted = (tokens.scope ?? '').split(' ');
    const missing = SCOPES.filter((s) => !granted.includes(s));
    if (missing.includes(SCOPES[0])) throw new UserError('The YouTube box wasn\'t ticked on Google\'s page, so uploads can\'t work. Press Sign in again and tick it.', 'not_signed_in');
    if (missing.length) log.warn('The analytics box wasn\'t ticked, so watch time won\'t show. Views and likes will.');
    let me = null; let why = null; try { auth.setCredentials?.(tokens); me = await ask(auth); } catch (error) { why = error; log.warn(`YouTube didn't say which channel that is: ${error.message}`); }
    if (!me && !why) throw new UserError('That Google account has no YouTube channel, so nothing was changed. Sign in again and pick the account your channel is under.', 'not_signed_in');
    if (!me && channels().some((c) => c.id)) throw new UserError('YouTube didn\'t say which channel you picked, so nothing was changed. Check your internet, wait a minute and try again.', 'not_signed_in');
    const kept = await keepSignIn(tokens, me, { fetchImpl }); log.ok(me ? `Signed in to YouTube as ${me.name}.` : 'Signed in to YouTube.'); return kept;
  } finally { clearTimeout(timer); server.close(); server.closeAllConnections?.(); }
}
