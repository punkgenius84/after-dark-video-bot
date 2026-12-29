// The AI writers. Each one takes a prompt and returns JSON text. None of them is
// needed when you bring your own script.
import { env } from './config.js';
import { plain } from './youtube-says.js';
import { UserError } from './logger.js';

// Tried in order, the best free one first. Google changes its free models often, so a model that is
// gone (404) or out of free requests (429) moves on to the next one. Each model has its own free
// requests, and the best ones have few a day, so small jobs like naming a list start on a Lite one.
const LITE = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']; const FLASH = ['gemini-3.8-flash', 'gemini-3.6-flash']; const BEST = ['gemini-helium', 'gemini-4-hydrogen'];
export const GEMINI_MODELS = [...BEST, ...FLASH, ...LITE];
export const SMALL_JOBS = [...LITE, ...FLASH];
export const LOOKING = [...FLASH, ...LITE]; // pictures and videos: many requests, so the best are left for scripts

export const NO_WRITER = 'To write a script, the bot needs an AI writer. Open Setup and add the free Gemini key. Your own scripts need no key.';

// A connection that drops for a moment is common, so a lost one is tried once more after 3 seconds.
const nap = () => new Promise((r) => { setTimeout(r, Number(process.env.WRITER_WAIT ?? 3000)); }); // the tests don't wait
export async function again(work) { try { return await work(); } catch (error) { if (error.why !== 'offline') throw error; await nap(); return work(); } }

// A mistake in this program is never "check your internet". A lost connection comes as "fetch failed", or with its cause.
const ownBug = (error) => [TypeError, ReferenceError, RangeError, SyntaxError].some((k) => error instanceof k) && !error.cause && !/^(?:fetch failed|terminated|network error|failed to fetch)/i.test(error.message);

async function post(fetchImpl, url, headers, body, timeout = 180000) {
  let response; let text;
  try {
    response = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) }); text = await response.text();
  } catch (error) {
    if (ownBug(error)) throw Object.assign(error, { why: 'odd' });
    throw Object.assign(new Error(`no answer (${error.cause?.code ?? error.message})`), { why: ['TimeoutError', 'AbortError'].includes(error.name) ? 'slow' : 'offline' });
  }
  if (!response.ok) {
    let reason = text.slice(0, 200);
    try { reason = JSON.parse(text).error?.message ?? reason; } catch { /* not JSON */ }
    throw Object.assign(new Error(`${response.status}: ${plain(reason)}`), { status: response.status });
  }
  return JSON.parse(text);
}

// Why a free writer didn't come through, in one word. whyNot() below has the sentence for it.
// The service itself turned this subject down. That is its own rule, so nothing here tries another way round it.
const REFUSED = /^(?:SAFETY|PROHIBITED_CONTENT|BLOCKLIST|SPII)$/; const refused = (said) => Object.assign(new Error(`it said no (${String(said).slice(0, 80)})`), { why: 'refused' });
const reasonFor = (error) => error.why ?? (error.status === 429 ? 'limit' : error.status === 401 || error.status === 403 || /api key/i.test(error.message) ? 'key' : error.status >= 500 ? 'busy' : error instanceof SyntaxError ? 'unreadable' : 'odd');
const WHY = {
  slow: 'The AI writer took too long to answer. Google\'s free Gemini is slow at busy times. Try again in a few minutes.',
  busy: 'Google\'s Gemini is too busy right now, so it turned the question down. Try again in a few minutes.',
  limit: 'Your free Gemini requests are used up for now. They come back by themselves: some within a minute, the daily ones overnight.',
  key: 'Google refused your Gemini key. Open Setup and paste it again, or make a new one there.',
  unreadable: 'The AI writer answered, but the answer couldn\'t be read. Trying again usually fixes that.',
  offline: 'The AI writer couldn\'t be reached. Check your internet, or that Ollama is running if you use that.',
  refused: 'The AI service itself said no to this one. That is its own rule, and the bot has no say in it.',
  odd: 'The AI writer couldn\'t do it this time. The log in data/logs/agent.log has its exact answer.',
};
export const whyNot = (error) => ({ why: reasonFor(error), text: WHY[reasonFor(error)] });

// A model that Google won't give this key is no reason to stop: only a refused key is.
const stops = (error) => error.why === 'offline' || error.why === 'refused' || error.status === 401 || (error.status === 403 && !/\bmodel/i.test(error.message)) || (error.status === 400 && /api key/i.test(error.message));
const LET_DOWN = { limit: 'their free requests are used up for now', busy: 'Google is too busy right now', slow: 'they took too long to answer' };
// Said on the page when the best ones didn't come through and a simpler one wrote it.
const simpler = (model, reasons) => `Gemini's best free models didn't write this (${LET_DOWN[reasons[0]] ?? 'they gave no usable answer'}), so a simpler one did: ${model}. Read it closely, or make it again later for a better script.`;

// quick: the model needn't think for long. small: a job a Lite model does well.
const noBy = (who, detail) => Object.assign(new UserError(`${who} said no to writing this one. That is the AI service's own rule, not this bot's, so the bot doesn't try to get around it. You can still make the video: write it yourself and pick My script. (${detail})`, 'ai_refused'), { why: 'refused' });
async function gemini(prompt, schema, { fetchImpl = fetch, video = null, timeout, quick = false, small = false, each } = {}) { // each: how long one model gets while there is another to go on to
  const models = env.geminiModel ? [env.geminiModel] : video ? FLASH : small ? SMALL_JOBS : GEMINI_MODELS;
  const failures = []; const reasons = [];
  for (const model of models) {
    const wait = each && model !== models.at(-1) ? each : timeout; try {
      const ask = (light) => again(() => post(fetchImpl, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': env.geminiKey }, {
        contents: [{ role: 'user', parts: [...(video ? [video] : []), { text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, ...(video ? { mediaResolution: 'MEDIA_RESOLUTION_LOW' } : {}), ...(light ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
      }, wait));
      let data; const light = quick && !/^gemini-2/.test(model); try { data = await ask(light); } catch (error) { if (!light || error.status !== 400 || /api key/i.test(error.message)) throw error; data = await ask(false); } // a model that doesn't know that setting
      const text = data.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('');
      const no = data.promptFeedback?.blockReason ?? data.candidates?.[0]?.finishReason; if (REFUSED.test(no ?? '')) throw refused(no); if (!text) throw new Error(`empty answer (${data.promptFeedback?.blockReason ?? data.candidates?.[0]?.finishReason ?? 'no reason given'})`);
      return { text, by: `Gemini (${model})`, ...(models === GEMINI_MODELS && models.indexOf(model) >= BEST.length ? { simpler: simpler(model, reasons) } : {}) };
    } catch (error) {
      failures.push(`${model}: ${error.message}`); reasons.push(reasonFor(error));
      if (stops(error)) break; // the other models have the same key and address
    }
  }
  // The one that helps most: a bad key first, then what the best model said.
  if (reasons.at(-1) === 'refused') throw noBy('Google\'s Gemini', failures.at(-1));
  const why = reasons.includes('key') ? 'key' : reasons.find((r) => r !== 'odd') ?? 'odd'; throw Object.assign(new UserError(`Gemini didn't write the script. ${WHY[why]} (${failures.join(' | ')})`, 'writer_failed'), { why });
}

async function ollama(prompt, schema, { fetchImpl = fetch } = {}) {
  let model = env.ollamaModel;
  if (!model) {
    const tags = await (await fetchImpl(`${env.ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(3000) })).json();
    model = tags.models?.[0]?.name;
    if (!model) throw new UserError('Ollama is running but has no model yet. Pull one first (see GUIDE.md).', 'writer_failed');
  }
  try {
    const data = await post(fetchImpl, `${env.ollamaUrl}/api/chat`, {}, { model, stream: false, format: schema, options: { num_ctx: 16384 }, messages: [{ role: 'user', content: prompt }] }, 1_200_000);
    return { text: data.message?.content ?? '', by: `Ollama (${model})` };
  } catch (error) { throw new UserError(`Ollama didn't write the script: ${error.message}`, 'writer_failed'); }
}

async function openai(prompt, schema, { fetchImpl = fetch } = {}) {
  try {
    const data = await post(fetchImpl, 'https://api.openai.com/v1/chat/completions', { Authorization: `Bearer ${env.openaiKey}` }, {
      model: env.openaiModel, messages: [{ role: 'user', content: prompt }], response_format: { type: 'json_schema', json_schema: { name: 'script', schema } },
    });
    const m = data.choices?.[0]?.message; if (m?.refusal && !m.content) throw noBy('OpenAI', m.refusal.slice(0, 160)); return { text: m?.content ?? '', by: `OpenAI (${env.openaiModel})` };
  } catch (error) { if (error.code === 'ai_refused') throw error; throw new UserError(`OpenAI didn't write the script: ${error.message}`, 'writer_failed'); }
}

// For small jobs nobody asked for by name, like naming a list. Never the paid one, whatever is set.
export async function freeWriter({ fetchImpl = fetch } = {}) { if (env.writer === 'openai') return env.geminiKey ? gemini : null; const writer = await pickWriter({ fetchImpl }); return writer === openai ? null : writer; }
// Three steps for a script instead of one. Only with Gemini: a paid writer would cost three times as much, and one on this PC would take three times as long.
export const thorough = (writer) => writer === gemini;
export const isPaid = (writer) => writer === openai;
// Gemini itself, for a job where somebody picked it by name, whatever WRITER says.
export const geminiWriter = () => (env.geminiKey ? gemini : null);
// Google's own Gemini can look at a public YouTube address. The other writers can't.
export const watcher = (writer) => (writer === gemini && env.geminiKey ? gemini : null);

export async function pickWriter({ fetchImpl = fetch } = {}) {
  const choice = env.writer;
  if (choice === 'none') return null;
  if (choice === 'openai') { if (!env.openaiKey) throw new UserError('WRITER=openai needs OPENAI_API_KEY in .env (paid).', 'no_writer'); return openai; }
  if (choice === 'gemini' || (choice === 'auto' && env.geminiKey)) { if (!env.geminiKey) throw new UserError('WRITER=gemini needs GEMINI_API_KEY in .env (free).', 'no_writer'); return gemini; }
  if (choice === 'ollama') return ollama;
  if (choice !== 'auto') throw new UserError(`WRITER=${choice} isn't one of: auto, gemini, ollama, openai, none`, 'no_writer');
  // Auto never picks the paid one. It costs money, so it has to be asked for by name.
  try { if ((await fetchImpl(`${env.ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(1500) })).ok) return ollama; } catch { /* not running */ }
  return null;
}
