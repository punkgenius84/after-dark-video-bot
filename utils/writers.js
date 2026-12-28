// The AI writers. Each one takes a prompt and returns JSON text. None of them is
// needed when you bring your own script.
import { env } from './config.js';
import { plain } from './youtube-says.js';
import { UserError } from './logger.js';

// Tried in order. Google changes its free models often, so a model that is gone
// (404) or out of free requests (429) moves on to the next one.
export const GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];

export const NO_WRITER = 'No AI writer is set up, so I can\'t write a script from a topic. Two free ways: open Setup on the page and add a free Gemini key, or install Ollama and pull a model. Or write the script yourself and run: node cli.js make --script my-scripts/your-file.md';

async function post(fetchImpl, url, headers, body, timeout = 180000) {
  let response;
  try {
    response = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  } catch (error) {
    throw Object.assign(new Error(`no answer (${error.cause?.code ?? error.message})`), { why: ['TimeoutError', 'AbortError'].includes(error.name) ? 'slow' : 'offline' });
  }
  const text = await response.text();
  if (!response.ok) {
    let reason = text.slice(0, 200);
    try { reason = JSON.parse(text).error?.message ?? reason; } catch { /* not JSON */ }
    throw Object.assign(new Error(`${response.status}: ${plain(reason)}`), { status: response.status });
  }
  return JSON.parse(text);
}

// Why a free writer didn't come through, in one word. whyNot() below has the sentence for it.
const reasonFor = (error) => error.why ?? (error.status === 429 ? 'limit' : error.status === 401 || error.status === 403 || /api key/i.test(error.message) ? 'key' : error.status >= 500 ? 'busy' : error instanceof SyntaxError ? 'unreadable' : 'odd');
const WHY = {
  slow: 'The AI writer took too long to answer. Google\'s free Gemini is slow at busy times. Try again in a few minutes.',
  busy: 'Google\'s Gemini is too busy right now, so it turned the question down. Try again in a few minutes.',
  limit: 'Your free Gemini requests are used up for now. They come back by themselves: some within a minute, the daily ones overnight.',
  key: 'Google refused your Gemini key. Open Setup and paste it again, or make a new one there.',
  unreadable: 'The AI writer answered, but the answer couldn\'t be read. Trying again usually fixes that.',
  offline: 'The AI writer couldn\'t be reached. Check your internet, or that Ollama is running if you use that.',
  odd: 'The AI writer couldn\'t do it this time. The log in data/logs/agent.log has its exact answer.',
};
export const whyNot = (error) => ({ why: reasonFor(error), text: WHY[reasonFor(error)] });

// quick: a small job, where Gemini 3 needn't think for long.
async function gemini(prompt, schema, { fetchImpl, video = null, timeout, quick = false }) {
  const models = env.geminiModel ? [env.geminiModel] : video ? GEMINI_MODELS.slice(0, 2) : GEMINI_MODELS;
  const failures = []; const reasons = [];
  for (const model of models) {
    try {
      const ask = (light) => post(fetchImpl, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': env.geminiKey }, {
        contents: [{ role: 'user', parts: [...(video ? [video] : []), { text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, ...(video ? { mediaResolution: 'MEDIA_RESOLUTION_LOW' } : {}), ...(light ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
      }, timeout);
      let data; const light = quick && /^gemini-3/.test(model); try { data = await ask(light); } catch (error) { if (!light || error.status !== 400 || /api key/i.test(error.message)) throw error; data = await ask(false); } // a model that doesn't know that setting
      const text = data.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('');
      if (!text) throw new Error(`empty answer (${data.promptFeedback?.blockReason ?? data.candidates?.[0]?.finishReason ?? 'no reason given'})`);
      return { text, by: `Gemini (${model})` };
    } catch (error) {
      failures.push(`${model}: ${error.message}`); reasons.push(reasonFor(error));
      if (error.status === 400 || error.status === 401 || error.status === 403) break;
    }
  }
  // The one that helps most: a bad key first, then what the best model said.
  const why = reasons.includes('key') ? 'key' : reasons.find((r) => r !== 'odd') ?? 'odd'; throw Object.assign(new UserError(`Gemini didn't write the script. ${WHY[why]} (${failures.join(' | ')})`, 'writer_failed'), { why });
}

async function ollama(prompt, schema, { fetchImpl }) {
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

async function openai(prompt, schema, { fetchImpl }) {
  try {
    const data = await post(fetchImpl, 'https://api.openai.com/v1/chat/completions', { Authorization: `Bearer ${env.openaiKey}` }, {
      model: env.openaiModel, messages: [{ role: 'user', content: prompt }], response_format: { type: 'json_schema', json_schema: { name: 'script', schema } },
    });
    return { text: data.choices?.[0]?.message?.content ?? '', by: `OpenAI (${env.openaiModel})` };
  } catch (error) { throw new UserError(`OpenAI didn't write the script: ${error.message}`, 'writer_failed'); }
}

// For small jobs nobody asked for by name, like naming a list. Never the paid one, whatever is set.
export async function freeWriter({ fetchImpl = fetch } = {}) { if (env.writer === 'openai') return env.geminiKey ? gemini : null; const writer = await pickWriter({ fetchImpl }); return writer === openai ? null : writer; }
export const isPaid = (writer) => writer === openai;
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
