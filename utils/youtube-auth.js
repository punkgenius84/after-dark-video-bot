// Google sign-in for a desktop app: the browser comes back to a temporary address
// on this PC, with PKCE and a state check. One sign-in replaces the old four.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { auth as googleAuth } from '@googleapis/youtube';
import { changeChannel, channels, fillIn, FIRST, freshTokens, isSignInFile, keepSignIn, mainChannel, nameOf, tokensOf, whoAmI } from './channels.js';
import { paths, writeJsonFile } from './config.js';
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

// The Google file. There can be a second one for a while: when you bring in the file of a new Google
// project, the channels you have stay signed in with the file they came with, and every new sign-in uses
// the new one. client_secret.json always goes with the first channel, since older versions know only
// that one. A file that no channel needs anymore is put aside.
const EXTRA = /^google-[0-9a-f]{12}\.json$/; const inConfig = (f) => path.join(paths.config, f); const files = () => { try { return fs.readdirSync(paths.config); } catch { return []; } };
const extras = () => files().filter((f) => EXTRA.test(f)).flatMap((f) => { try { const data = JSON.parse(fs.readFileSync(inConfig(f), 'utf8')); return [{ file: f, data, added: Number(data.added) || 0, ...checkClient(data) }]; } catch { return []; } });
const addedAt = () => { try { return Number(JSON.parse(fs.readFileSync(inConfig(CLIENT_FILE), 'utf8')).added) || 0; } catch { return 0; } };
const isFirst = (f) => /^client_secret.*\.json$/i.test(f) || f === 'credentials.json'; const aside = (f) => { if (fs.existsSync(inConfig(f))) fs.renameSync(inConfig(f), inConfig(`${f}.old`)); };
const nameFor = (id) => `google-${crypto.createHash('sha256').update(id).digest('hex').slice(0, 12)}.json`;
// The one that a new sign-in uses.
export function newestClient() { const more = extras().sort((a, b) => b.added - a.added)[0]; if (!more) return readClient(); let first = null; try { first = readClient(); } catch { return more; } return more.added >= addedAt() ? more : first; }
function clientOf(tokens) { let first = null; let why = null; try { first = readClient(); } catch (error) { why = error; } if (!tokens.client_id || tokens.client_id === first?.id) { if (first) return first; throw why; } const own = extras().find((x) => x.id === tokens.client_id); if (own) return own; throw new UserError('The Google file this channel was signed in with isn\'t in the config folder anymore. Sign in to it again in Setup.', 'not_signed_in'); }
// Takes in a file from Google. Gives back whether channels stay signed in with an earlier one.
export function addClient(data, { now = Date.now() } = {}) {
  const client = checkClient(data); fs.mkdirSync(paths.config, { recursive: true }); let first = null; try { first = readClient(); } catch { /* the first one */ } const list = channels();
  if (first && list.length && first.id !== client.id) { for (const c of list) { const t = tokensOf(c); if (!t.client_id) writeJsonFile(inConfig(c.file), { ...t, client_id: first.id }, 0o600); } writeJsonFile(inConfig(nameFor(client.id)), { ...data, added: now }, 0o600); tidyClients(); return { kept: true }; }
  for (const f of files()) if (isFirst(f) || EXTRA.test(f) && !list.length || (isSignInFile(f) && first?.id !== client.id)) aside(f);
  writeJsonFile(inConfig(CLIENT_FILE), { ...data, added: now }, 0o600); return { kept: false };
}
// After a sign-in or a removal: the first channel's file is client_secret.json, and what nobody uses goes.
export function tidyClients() {
  const more = extras(); if (!more.length) return; const list = channels(); const used = new Set(list.map((c) => tokensOf(c)?.client_id).filter(Boolean)); const newest = newestClient(); let first = null; try { first = readClient(); } catch { /* it's gone */ }
  const top = list.find((c) => c.file === FIRST); const want = top ? tokensOf(top).client_id ?? first?.id : list.length ? first?.id : newest.id; const next = more.find((x) => x.id === want);
  if (next && next.id !== first?.id) { const old = files().find(isFirst); let data = null; try { data = old && JSON.parse(fs.readFileSync(inConfig(old), 'utf8')); } catch { /* unreadable */ } if (first && data && used.has(first.id)) writeJsonFile(inConfig(nameFor(first.id)), { added: 0, ...data }, 0o600); for (const f of files().filter(isFirst)) aside(f); writeJsonFile(inConfig(CLIENT_FILE), next.data, 0o600); fs.rmSync(inConfig(next.file), { force: true }); first = next; }
  for (const x of extras()) if (x.id === first?.id) fs.rmSync(inConfig(x.file), { force: true }); else if (!used.has(x.id) && x.id !== newest.id) aside(x.file);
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
  let tokens = channel && tokensOf(channel); if (!tokens) { readClient(); throw new UserError('You aren\'t signed in to YouTube yet. Open Setup and press Sign in to YouTube.', 'not_signed_in'); }
  const client = clientOf(tokens);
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
  const client = newestClient(); const state = crypto.randomBytes(24).toString('base64url');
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
    const kept = await keepSignIn({ ...tokens, client_id: client.id }, me, { fetchImpl }); tidyClients(); log.ok(me ? `Signed in to YouTube as ${me.name}.` : 'Signed in to YouTube.'); return kept;
  } finally { clearTimeout(timer); server.close(); server.closeAllConnections?.(); }
}
