import { spawnSync } from 'node:child_process';
let text = ''; for await (const c of process.stdin) text += c;
const file = JSON.parse(text || '{}').tool_input?.file_path ?? '';
if (/\.m?js$/.test(file)) { const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }); if (r.status) { console.error(r.stderr); process.exit(2); } }
