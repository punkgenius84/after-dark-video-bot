import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SMALL } from './helpers.js';
import { parseScript } from '../utils/script-file.js';
import { checkFacts } from '../agents/fact-check-agent.js';
import { htmlToText, readPage, readSources } from '../utils/research.js';

const source = (text) => [{ name: 'Report', url: 'https://example.com', text }];
const check = (line, sources, extra = '') => checkFacts(parseScript(`${extra}${SMALL.replace('A second lock slows a thief down.', line)}`), sources);

test('the made-up lines from the old version are all caught', () => {
  for (const line of ["90% of people don't understand locks correctly.", 'Locks have grown by 300% in the last year alone.', 'Only 1 in 10 people are using locks effectively.', 'Experts predict locks will be worth billions.', "I've spent months researching this topic."]) {
    assert.equal(check(line, source('Locks are useful. Nothing here has a figure.')).needsReview, true, line);
  }
});
test('a figure passes only when a source has it, rounding included', () => {
  const report = source('In 2025 there were 971 complaints with losses of $17,366,758, up 12.6 percent.');
  for (const good of ['In 2025 people lost $17.4 million.', 'There were 971 complaints.', 'That is 13% more.', 'About $17 million was lost.']) assert.equal(check(good, report).needsReview, false, good);
  for (const bad of ['People lost $18.4 million.', 'There were 972 complaints.', 'That is 17,366,758 people and 971 percent.', 'Losses tripled.', 'In 2024 people lost money.']) assert.equal(check(bad, report).needsReview, true, bad);
});
test('a vague source can\'t back an exact claim', () => { assert.equal(check('They lost $17.4 million.', source('They lost about $17 million.')).needsReview, true); });
test('your own note counts, and is labelled as yours', () => {
  const r = check('There were 971 reports.', [], 'note: 971 reports, page 25\n'); assert.equal(r.needsReview, false); assert.equal(r.figures[0].status, 'your note');
});
test('a source that can\'t be opened means "not checked", never "fine"', async () => {
  const sources = await readSources([{ name: 'Gone', url: 'https://example.com/x' }], { fetchImpl: async () => new Response('', { status: 404 }), checkHost: async () => {} });
  const r = check('There were 971 reports.', sources); assert.equal(r.figures[0].status, 'not checked'); assert.equal(r.needsReview, true); assert.match(r.unreadSources[0].error, /404/);
});
test('sources can\'t reach into the home network, even by redirect', async () => {
  for (const url of ['http://127.0.0.1/', 'http://192.168.1.1/', 'http://[::1]/', 'http://169.254.169.254/', 'file:///etc/passwd']) await assert.rejects(readPage(url, { fetchImpl: async () => assert.fail('it was fetched') }), /private network|only http/, url);
  await assert.rejects(readPage('http://93.184.216.34/', { fetchImpl: async () => new Response('', { status: 302, headers: { location: 'http://192.168.1.1/' } }) }), /private network/);
});
test('page text drops scripts and keeps figures', () => { assert.equal(htmlToText('<script>var x="99%"</script><p>Cost &#36;5 &amp; up</p>'), 'Cost $5 & up'); });

test('a warning about a number shows only when the page really has another one', () => {
  const said = (line, page) => checkFacts({ title: 'x', notes: [], sources: [{ name: 'P', url: 'https://p.example/a' }], scenes: [{ kind: 'statement', heading: 'h', narration: line, items: [], marks: [], big: '', label: '', columns: [] }] }, [{ name: 'P', url: 'https://p.example/a', text: page }]).needsReview;
  for (const [line, page] of [['It costs $25 a month.', 'The plan costs 25 dollars per month.'], ['It costs $25 a month.', 'Pay USD 25 per month.'], ['It costs twenty five dollars.', 'It is $25.'], ['XRP is at $2.10 now.', 'XRP price today: $2.0998, up 1.2%.'], ['The price rose 8% in two days.', 'Shares jumped 8 percent over two days.'], ['They lost $17.4 million.', 'Losses reached $17,366,758.'], ['Rates fell to 4.25%.', 'to 4.25 percent'], ['Hold the button for five seconds.', 'x'], ['There are three ways to stop them.', 'x'], ['Step 2 is easy.', 'x'], ['Turn it a quarter turn.', 'x'], ['Set it to 9 PM.', 'x'], ['Use a 2x4.', 'x']]) assert.equal(said(line, page), false, `${line} | ${page}`);
  for (const [line, page] of [['It costs $25 a month.', 'The plan costs 35 dollars per month.'], ['It costs $25 a month.', '25 people came.'], ['XRP is at $3.10 now.', 'XRP price today: $2.10.'], ['The price rose 18% in two days.', 'Shares jumped 8 percent.'], ['They lost $17 billion.', 'Losses reached $17,366,758.']]) assert.equal(said(line, page), true, `${line} | ${page}`);
});

// Lines and page text from a real video, where a loose figure somewhere on a page made the line look backed.
test('a date or a loose figure on a page doesn\'t turn a line green', () => {
  const page = source('The panel took place on January 21, 2026.\n4% $100 on Gemini at the ask pays $1,428.\nThe odds moved in December.');
  const of = (line, figure, pages = page) => check(line, pages).figures.find((f) => f.figure === figure && f.sentence.startsWith(line.slice(0, 12)));
  const opened = of('XRP opened 2026 around $1.84.', '2026'); assert.match(opened.part, /2026 is on the page, but the rest of this line isn't/); assert.equal(of('XRP opened 2026 around $1.84.', '$1.84').status, 'not found');
  assert.match(of('If your bank pays you next to nothing and an app pays you 3 or 4%, where does your money go?', '4%').part, /maybe about something else/);
  assert.ok(of('Now (December 2026) it is $279 billion.', '2026').part); assert.ok(of('The vote was on December 21.', '21').part, 'another month');
  assert.match(check('If your bank pays you next to nothing and an app pays you 3 or 4%, where does your money go?', page).summary, /1 of them only in part/);
});
test('a line that says the same thing stays green, and so does a year by itself', () => {
  const page = source('XRP closed at $0.75 on December 28, 2026, down 59.2% from its December 31, 2025 close.\nThe Clarity Act got 49 votes and needed 60 to move forward in the Senate.');
  for (const line of ['That\'s a drop of about 59%.', 'The act needed 60 votes to move forward in the Senate.', 'It got 49 votes.', 'That was in 2026.', 'On December 28, 2026 it closed at $0.75.']) { const r = check(line, page); const mine = r.figures.filter((f) => f.sentence === line); assert.ok(mine.length, line); for (const f of mine) { assert.equal(f.status, 'in source', line); assert.equal(f.part, undefined, `${line} ${f.figure}`); } }
});
test('a page that backs a line only in part never holds a video up by that', () => {
  const r = check('The committee counted 49 orange lamps beside the harbour wall.', source('49 lamps stood there. Tickets cost $49.'));
  assert.equal(r.figures[0].status, 'in source'); assert.equal(r.needsReview, false); assert.ok(r.figures[0].part); assert.ok(check('There are 49 states.', source('Tickets cost $49.')).figures[0].part, 'money isn\'t a count');
});
