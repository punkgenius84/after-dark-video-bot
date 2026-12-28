// The page is opened by a real browser, and an address in a script can come from anybody.
// So the browser gets no line of its own: everything it asks for goes through this small
// gate, which looks each name up itself, refuses the home network, and connects to the
// very address it checked. It also stops a page that keeps on loading.
import dns from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';
import { isPrivate } from '../research.js';

const MAX_BYTES = 60_000_000; const MAX_OPEN = 80;

export async function publicAddress(host) {
  const name = host.replace(/^\[|\]$/g, ''); const all = net.isIP(name) ? [{ address: name, family: net.isIP(name) }] : await dns.lookup(name, { all: true });
  // An IPv6 address can carry an IPv4 one inside it, like ::ffff:7f00:1 for this PC.
  if (!all.length || all.some((a) => isPrivate(a.address) || /^(?:::|64:ff9b:|2002:|ff)/i.test(a.address))) throw new Error('that address is on a private network'); return all.find((a) => a.family === 4) ?? all[0];
}

export async function openGate({ lookup = publicAddress, ports = [80, 443] } = {}) {
  let bytes = 0; const open = new Set(); const refused = new Set();
  const connect = async (host, port) => {
    if (!ports.includes(port) || open.size >= MAX_OPEN * 2 || bytes > MAX_BYTES) throw new Error('refused'); const { address, family } = await lookup(host);
    const s = net.connect({ host: address, port, family }); hold(s); s.on('data', (c) => { bytes += c.length; if (bytes > MAX_BYTES) closeAll(); }); await new Promise((yes, no) => { s.once('connect', yes); s.once('error', no); s.setTimeout(20000, () => s.destroy(new Error('too slow'))); }); return s;
  };
  function hold(s) { open.add(s); s.on('error', () => {}); s.once('close', () => open.delete(s)); } function closeAll() { for (const s of open) s.destroy(); }
  const no = (socket, host) => { refused.add(host); socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'); };
  const server = http.createServer(async (req, res) => {
    // Plain http pages. The browser sends the whole address here.
    let url; try { url = new URL(req.url); if (url.protocol !== 'http:' || !['GET', 'HEAD', 'POST'].includes(req.method)) throw new Error('refused'); } catch { res.writeHead(403).end(); return; }
    try {
      const socket = await connect(url.hostname, Number(url.port || 80)); const headers = { ...req.headers, connection: 'close' }; delete headers['proxy-connection'];
      const out = http.request({ createConnection: () => socket, method: req.method, path: url.pathname + url.search, headers }, (back) => { res.writeHead(back.statusCode, back.headers); back.pipe(res); back.on('error', () => res.destroy()); }); out.on('error', () => res.destroy()); req.pipe(out);
    } catch { refused.add(url.hostname); if (!res.headersSent) res.writeHead(403); res.end(); }
  });
  server.on('connection', hold);
  server.on('connect', async (req, socket, head) => {
    const at = /^(\[[0-9a-f:.]+\]|[^:]+):(\d+)$/i.exec(req.url); if (!at) return no(socket, req.url);
    try { const far = await connect(at[1], Number(at[2])); socket.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (head.length) far.write(head); far.pipe(socket); socket.pipe(far); far.once('close', () => socket.destroy()); socket.once('close', () => far.destroy()); } catch { no(socket, at[1]); }
    return undefined;
  });
  server.on('clientError', (_, s) => s.destroy()); await new Promise((yes, bad) => { server.once('error', bad); server.listen(0, '127.0.0.1', yes); });
  return { port: server.address().port, refused, get bytes() { return bytes; }, close: () => { closeAll(); server.close(); } };
}
