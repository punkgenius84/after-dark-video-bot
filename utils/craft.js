// What a script is held to so people stay with it, in the words the AI writer reads. It works for
// any subject. The rules say what to do, and the example shows it: a model copies the standard it
// sees much better than it follows a list of don'ts. EXAMPLE is written for this bot, holds nothing
// that needs a source, and copiedRun keeps its sentences out of real scripts.
export const EXAMPLE = `Your weakest password isn't the short one. It's the one you used twice. Say a little forum you forgot about gets broken into. Nobody wants the forum. They want the email address you gave it, and the password that goes with it. Then a program tries that pair everywhere else: your mail, your bank, the store that has your card. And if it opens your mail? They don't need your other passwords anymore. They just press "forgot password", and the reset link comes to them. So tonight, fix one. Give your email a password you use nowhere else, and turn on the second step. After that, the little forum can spill everything it has on you, and it opens nothing. The short one was never the problem.`;

const PAIRS = [
  ['Many homeowners are discovering the benefits of maintaining their gutters regularly.', 'The stain on your bedroom ceiling started in the gutter.'],
  ['It is important to let the dough rest for the best results.', 'Skip the rest and the dough fights you. Every time you roll it out, it pulls right back.'],
  ['Stay alert and always verify who you are talking to.', 'Hang up. Then call the number on the back of your card, not the one that called you.'],
];

export function craftRules({ short = false } = {}) {
  return `What makes people stay:
- One idea carries the whole video. Everything that doesn't serve it goes, also when it's true.
- The first sentence is the strangest, costliest or most familiar thing you have. No setting the scene, no "have you ever wondered", no naming the subject first.
- Be concrete. A person does something, a thing breaks, a number counts something you can picture. After each line ask "like what?" and write that instead.
- Every line makes the viewer want the next one. The next line answers it, turns it or makes it worse. That is in what the lines say, not in putting "so" or "but" in front of them.
- The turn comes past the middle: the fact that makes them see the rest differently.
- If the title or a line asks a question, answer it out loud, plainly.
- Say a thing once. Then trust the viewer.
- ${short ? 'It is a Short. No introduction, no list of tips, no goodbye. It ends the second the payoff is said. When the last line can lead back into the first by itself, good. Never write a filler line to get there.' : 'Every 20 to 30 seconds something changes: a new question, a case, a surprise, the picture turned around.'}
- End on the one thing the viewer can now do, check or say. Not on a summary, not on "stay safe", not on "remember".
- Somebody who is only accused or charged, and isn't famous, goes without a name: "a man from New York". So does a victim who isn't.

Throw out any line that would fit in a video on another subject. Weak, then strong:
${PAIRS.map(([a, b]) => `- "${a}" → "${b}"`).join('\n')}

This is the standard, on another subject. Match how it moves. Don't borrow its words, its subject or its first line:
"""${EXAMPLE}"""`;
}
