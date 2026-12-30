// Points the agent at a throwaway folder before anything else loads.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';

export const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'yta-test-'));
for (const k of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'OPENAI_API_KEY', 'ELEVENLABS_API_KEY', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN']) process.env[k] = '';
Object.assign(process.env, { DATA_DIR: path.join(temp, 'data'), CONFIG_DIR: path.join(temp, 'config'), WRITER: 'auto', SCRIPT_CARE: 'quick', OLLAMA_URL: 'http://127.0.0.1:9', WRITER_WAIT: '1' });
after(() => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 }));

export const SMALL = `title: Two locks beat one
description: A short test script.
tags: locks, safety
source: Lock report | https://example.com/locks
## Two locks beat one
[title]
[icon] lock
A second lock slows a thief down.
## What to do
[steps]
- Fit a deadbolt
- Lock the back door
Fit a deadbolt first. Then lock the back door too.
`;
// A stand-in voice: a tone as long as the sentence would take. Tests only.
export const tone = async (text) => {
  const n = Math.round(24000 * Math.max(0.4, text.split(' ').length / 5));
  return Int16Array.from({ length: n }, (_, i) => Math.sin(i / 24000 * 2 * Math.PI * 220) * 9000);
};
export const pages = (map) => async (url) => (map[url] ? new Response(map[url], { headers: { 'content-type': 'text/plain' } }) : new Response('gone', { status: 404 }));
export const open = { checkHost: async () => {} };
