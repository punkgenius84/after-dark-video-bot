// Stops Claude from uploading, approving, or opening private files. A person does
// those in the dashboard. Exit code 2 blocks the call and shows the reason.
let text = ''; for await (const c of process.stdin) text += c;
const { tool_input: input = {} } = JSON.parse(text || '{}');
const command = input.command ?? ''; const file = (input.file_path ?? '').replace(/\\/g, '/');
const stop = (why) => { console.error(why); process.exit(2); };
// A law goes on screen only after the owner read it, and that yes is theirs.
const looks = /^\s*(?:cat|type|less|head|tail|Get-Content)\s+[^|;&<>]*$/.test(command);
if ((/asks\.json/.test(command) && !looks) || /\/api\/videos\/\S+\/asks/.test(command) || (/(?:^|\/)asks\.json$/.test(file) && ('content' in input || 'new_string' in input))) stop('What goes on screen, and the yes to a law, are set by the channel owner in the dashboard (npm start). You may read asks.json, not change it.');
if (/cli\.js["']?\s+(?:approve|upload|resend|reset|spend)\b/.test(command)) stop('Approving, uploading and spending are for the channel owner. Ask them to do it in the dashboard (npm start).');
const secret = /(?:^|[\s"'=/\\])(?:\.env(?![.\w])|config[/\\](?!README)\S+|\S*tokens\.json|\S*client_secret\S*|\S*data[/\\](?:my-(?:voice|face)|talk|videos[/\\][^\s/\\]+[/\\]recording))/;
if (secret.test(command) || /(?:^|\/)\.env$|(?:^|\/)config\/(?!README)|(?:^|\/)data\/(?:my-(?:voice|face)|talk)\/|(?:^|\/)data\/videos\/[^/]+\/recording\//.test(file)) stop('That is a private file (keys, sign-in or a voice recording). Work without reading it. node cli.js doctor shows whether it is set up.');
