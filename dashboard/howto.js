// The How to page: what to press, in order, for each thing people want to do. Words between two
// stars are names of buttons and parts. test/howto.test.js checks that each one is really there.
(() => {
  const TOPICS = [
    { id: 'every', title: 'Open the bot, and close it', time: 'every time', steps: [
      'Double-click **After Dark Video Bot** on your desktop. The bot opens in a window of its own, without tabs. A small black window goes along with it. Leave that one alone.',
      'Closing the bot\'s window doesn\'t close the bot. It goes on in the background, and the icon brings the window back.',
      'Done? Press **Quit** at the top. When it\'s in the middle of something it asks: **Save and quit** keeps what is done and offers to go on next time, **Quit now** drops only that one video, and **Keep working** goes back.',
      'New versions go in by themselves when you open the bot. It checks each one first, and starts again when it\'s in. Your videos, voice and keys stay. When you\'re busy it waits, and a line at the top has the button **Put it in now**. The switch for it is in [Setup](#setup/update).'],
    more: 'Want it in the taskbar? Right-click its button there while the window is open, and pin it. No icon on your desktop? Press **Put the icon on my desktop** in [Setup](#setup/update). The first time you record, the window asks for your microphone again, because Windows counts it as another browser. Rather have a tab in your browser? The tick for that is right under the icon button.' },
    { id: 'first', title: 'Make your first video', time: 'about 10 minutes, most of it waiting', steps: [
      'Open [Setup](#setup). Type your channel\'s name and press **Save**.',
      'Press **Get the free voices** and wait until it says Ready. That happens once.',
      'Open [Make](#make/script). The tabs at the top are the kinds of video: **Trends**, **A topic**, **My script**, **My recording**, **Reaction** and **Voice over**. Stay on **My script**. **Quick test** is picked already.',
      'Press **Make this video** and watch the bot work. When it\'s done, the video opens by itself.',
      'Press play. If you hear the voice and see the words light up, everything works.'],
    more: 'Nothing goes on YouTube by itself, ever. You watch each video and approve it first.' },
    { id: 'make', title: 'Pick the length, the voice, the look and the rest', steps: [
      'Every tab on [Make](#make) goes the same way: 1 is what it\'s about, 2 is **Look and sound**, and then the big button.',
      'Pick **Wide** for a normal video or **Short** for a Short. The lengths change with it: a Short can be 30 seconds to 3 minutes, a wide one 3, 6 or over 8 minutes.',
      'Press **All voices**, **All looks** or **Music and songs** to open that part, and **Done** to close it.',
      'Captions, sound effects, a talking face and the fact check are under **More options**.',
      'Like it this way? Press **Start with these choices every time** under **More options**.'],
    more: 'The picture on the right is a real frame of your video. The arrows next to it go through the scenes. A Short longer than a minute gets blocked on YouTube when somebody else\'s claimed music is in it. The bot\'s own music is fine.' },
    { id: 'script', title: 'Use your own script', needs: 'No key needed', steps: [
      'Open [My script](#make/script) on Make and press **Paste a script**. Paste the words, or type them. Plain text is fine.',
      'Or press **Open the folder** and drop your .txt file in. It shows up on the list by itself.',
      'Pick it. Under the list you see how it is cut into parts. A blank line in your text starts a new part.',
      'Not right? Press **Change the parts**. You can type other words, join two parts, or put a blank line where one should be cut. Then press **Keep these parts**.',
      'Look at the picture on the right. The arrows next to it go through your parts.',
      'Press **Make this video**.'],
    more: 'Your words are never changed. Lines like "Scene 1", "[music]" or "NARRATOR:" are not read out loud, and the page shows which ones it left out. A Word file or a PDF has to become plain text first: copy the words and paste them. Have a figure in it? Add a line like "Source: https://..." and the bot checks the figure against that page.' },
    { id: 'topic', title: 'Let the bot write it from a topic', needs: 'Needs the free Gemini key', steps: [
      'Open [A topic](#make/topic) on Make and type what the video is about.',
      'Type your own take under it, and the address of a page you trust if you have one. This is what makes it yours. A price, a prediction or a number in it is said the way you typed it, as your opinion.',
      'Pick a **Length** and press **Make this video**.',
      'It writes three first lines and waits. Press **Hear it**, then **Use this one** on the best. The rest goes by itself.'],
    more: 'Not now? **Save it for later** keeps the topic on a list. Don\'t want to pick the first line? Take the tick off **Let me pick the opening first**. A title that hooks, like "A coin to $1,000", keeps its words and its number, and the video explains what it would take. Want nothing held back over facts? Set **Fact check** to **Off**.' },
    { id: 'trends', title: 'Let Trends find the idea', needs: 'Needs YouTube connected and the free Gemini key', steps: [
      'Open [Trends](#make/trends) on Make and pick a few topics of two or three words, like "home security".',
      'Wait for the list. It shows what people watch on your topics this week.',
      'Press **Pick one and make it**, and the bot takes the best one for you. Or press **Make this video** on the one you like.',
      'Want it your way? Press **Change it first**, pick **My own words** and type your take before you make it. Your prices and predictions go in as you type them.'],
    more: 'It never copies a title, a picture or a clip. It finds news pages about the subject and writes a new script. Under **Let it look every day** it can look by itself, and make one draft a day. The bot has to be open for that.' },
    { id: 'like', title: 'Make one like a video people watch', needs: 'Needs YouTube connected and the free Gemini key', steps: [
      'Open [Trends](#make/trends) and press **Top videos** or **Hot on Google** at the top. Or stay on **Your topics**.',
      'Press **Change it first** on the one you like. You see how that video is built. Change any line you want.',
      'To get closer, press **Get closer with its transcript**. On YouTube, open the text under the video, show the transcript, mark all of it and copy it.',
      'Come back to the bot. It picks up what you copied. Then press **Make one like this**, or **Make this video**.'],
    more: 'It follows the way the video is built, never its words. Your video gets its own facts and its own sentences. The bot deletes the transcript when the script is written, or after a day. YouTube doesn\'t let a program get it, so the copying is yours to do.' },
    { id: 'mine', title: 'Make it sound like your channel', needs: 'Works with scripts that Gemini writes', steps: [
      'Open [Trends](#make/trends) and press **Make it sound like your channel**.',
      'Type what your channel is about. Trends about something else get passed over.',
      'Type what you think, one thing on each line. When one fits the subject, the video stands on it, with your numbers as they are.',
      'Under **How you talk**, paste a few things you really said. Press **Save**.'],
    more: 'All of it can stay blank. The bot never makes up an opinion for you.' },
    { id: 'talk', title: 'Talk, and say "hey AI" to put things on screen', needs: 'No key needed. English only', steps: [
      'Open [My recording](#make/talk) on Make. Pick your **Microphone**. A phone that is linked as a camera may send its picture and no sound, and the page says so when it hears nothing.',
      'Press **Record my voice** or **Record with my camera**. Or drop in a file from your phone.',
      'Talk like you always do. When you want something on the screen, say "hey AI", say what you want, then wait a second and go on.',
      'Press **Listen to it**. The first time it downloads what it needs to hear you.',
      'Look over the list. For each thing, pick **Full screen**, **Half, next to me** or **Small, beside me**, and left or right. Take out what you don\'t want. Say yes to each law.',
      'Press **Make the video**.'],
    more: 'Try "hey AI, put a clock on the left side of my head", "hey AI, show the law on wire fraud", "hey AI, give me a Bitcoin chart for December 15th 2023" or "hey AI, show a clip of the ocean at night". Left is the left side of the picture. Those words are cut out of the video. After the draft is made, **Change it** opens the list again.' },
    { id: 'react', title: 'React to a video', needs: 'No key needed. You need the video as a file, and a camera', steps: [
      'Open [Reaction](#make/react) on Make and pick the video you react to, or drop it in.',
      'Press **Record my reaction**. Wear headphones, so the video\'s sound doesn\'t end up in your microphone.',
      'Press **Play the video** and talk. Press it again to stop the video while you say more. The bot remembers where you stopped it. Then press **Stop recording**.',
      'Place yourself. Drag yourself to any spot in the picture, or pick another shape, **Only me** or **Only the video**.',
      'Would you cover something later on? Go to that moment and press **Move me from here on**. You can do that as often as you like.',
      'Press **Make this video**. Watch it and approve it, like any video.'],
    more: 'Recorded yourself somewhere else already? Drop that file in, and line the two up once with **The video starts here**. The bot doesn\'t download videos from YouTube, because YouTube\'s rules forbid that to programs. Ask the maker for the file, or react to something of your own. Talk about what you see and stop the video often. A video that mostly plays somebody else\'s work can be claimed or lose its ads, and saying whose it is doesn\'t change that.' },
    { id: 'over', title: 'Put a voice over your own video', needs: 'No key needed', steps: [
      'Open [Voice over](#make/over) on Make.',
      'Drop your video in and type a title.',
      'Type what the voice says. A blank line is a pause of one second.',
      'Press **Make this video**.'] },
    { id: 'change', title: 'Change a video, or delete it', steps: [
      'Open [Videos](#videos). Each video has **Change it** and **Delete**, at every stage.',
      '**Change it** opens Make with what the video was made with. **Keep its words** changes only the look, the voice, the length or the shape. You can also type in the words, or have them written new.',
      'Press the big button. It makes a new video, and the old one stays until you delete it.',
      'In the middle of making one? **Stop and change it** and **Stop and delete it** are right there.'],
    more: 'A video that is on its way to YouTube has to get there first. What is on YouTube stays on YouTube, whatever you do here. A Short that was cut from a long video is changed on the long one.' },
    { id: 'week', title: 'Plan a whole week', needs: 'Your own scripts need no key. Ideas need the free Gemini key', steps: [
      'Open [Week](#week) and pick the days.',
      'Type your ideas, one on each line, or pick some of your own scripts. Trends can fill the days that are left.',
      'Press the **Plan** button and look it over. Change, swap or drop any day.',
      'Press the big **Make** button. Leave the bot open and the PC awake. It makes one after another. Did you quit? It goes on when you open the bot again.',
      'Watch each one and approve it for its day. Uploaded with a time, it goes public by itself, also when the bot is closed.'] },
    { id: 'approve', title: 'Check it, approve it and upload it', steps: [
      'Open the video under [Videos](#videos). The page has numbers: 1 is watch it, all the way through.',
      '2 is fix what matters. It lists slow spots, facts to check yourself and clips you can swap.',
      '3 is the thumbnail. Pick one, or type other words on it. Take the tick off **Put words on it** to go without. With the free Cloudflare key, **Make a new picture with AI** gets you a new one.',
      '4 is approve. Pick who can see it (and the channel, if you have more than one), or a day and a time, answer YouTube\'s questions and press **Approve**. Nothing is sent yet.',
      '5 is **Upload to YouTube**. Changed your mind before that? Press **Take my approval back**.'],
    more: 'No YouTube connected? The same page says how to upload it yourself, with buttons that copy the title, the description and the tags. Don\'t like it? **Change it** and **Delete** are on the same page.' },
    { id: 'shorts', title: 'Cut Shorts from a long video', needs: 'No key needed', steps: [
      'Open a finished wide video and go to **Cut Shorts from this video**.',
      'Play the parts it suggests. Change where one starts or ends if you like, and tick the ones you want.',
      'Press **Make** under the list. Each one is drawn again in the tall shape.',
      'Watch each Short and approve it, like any video.'] },
    { id: 'share', title: 'Send a Short to X, TikTok and other places', needs: 'X by hand needs nothing. The rest needs a free Buffer account', steps: [
      'Open a finished Short under [Videos](#videos) and go to **Send it to other places**. Change the words if you like.',
      'For X by hand: press **Open X with these words**, then **Show me the file**, drag the file into the post, and press Post on X yourself.',
      'Want the bot to send it? Open [Setup](#setup/share) once, go to **Other places for your Shorts** and follow the four steps.',
      'Back on the Short\'s page, tick the places, answer the question about AI and press **Send it now**. It goes out right away, for everyone to see.'],
    more: 'Nothing goes out by itself, and nothing goes twice. When an answer gets lost, the page asks you to look if the post is there. Only Shorts can be sent, and only the ones you press Send for. The bot can\'t take a post back, so delete it on that site.' },
    { id: 'spanish', title: 'Add Spanish subtitles', needs: 'Free, with Gemini or with a translator on this PC', steps: [
      'Open a finished video and go to **Spanish subtitles**.',
      'Pick who writes them, and press **Write the Spanish subtitles**.',
      'Read them, or let somebody who speaks Spanish read them. Look at the marked lines first.',
      'Press **Approve the Spanish**. It goes up with the video.'] },
    { id: 'voice', title: 'Use your own voice', needs: 'No key needed. 367 MB, once', steps: [
      'Open [Setup](#setup/voice) and go to **Your own voice**.',
      'Press **Record** and read the text out loud in a quiet room. Or use a recording from your phone. That often sounds better.',
      'Listen to it, tick that it\'s your voice, and press **Use this recording**.',
      'On [Make](#make), press **All voices** and pick **My own voice**.',
      'Press **Start with these choices every time** under **More options** to keep it.'] },
    { id: 'skin', title: 'Give the app another skin', steps: [
      'Open [Setup](#setup/skin) and go to **Skin of this app**.',
      'Pick a kind, like Player or Hi-Fi, then one of its five skins. The page changes right away.', 'The skins from Player to Machines have a small display at the top. It fills up while a video is being made, and moves with the sound when you play one.'],
    more: 'It changes only these pages. How your videos look is picked on Make.' },
    { id: 'keys', title: 'Get the free keys and connect YouTube', steps: [
      'Gemini writes scripts for you. In [Setup](#setup/writer), sign in to Google with the first link, then press **Open the page that makes the key**. Copy the key, paste it and press **Test and save**.',
      'Pixabay gives you many more video clips. In [Setup](#setup/footage), create a free account with the first link, then open the page that shows your key with the second one.',
      'YouTube lets the bot upload and find trends. In [Setup](#setup/youtube), follow the steps from top to bottom. It takes about ten minutes, once.',
      'Cloudflare makes a thumbnail picture when none of the 26 ready-made ones fits your video. In [Setup](#setup/paint), create a free account with the first link, then open the page that makes the key with the second one. The steps there say which box gets what.'],
    more: 'Did a link show a sign-in page? Sign in, come back to the bot and press the same link again. The keys stay on this PC. Never show them to anybody or paste them in a chat.' },
    { id: 'channels', title: 'Use more than one YouTube channel', needs: 'Needs YouTube connected', steps: [
      'At the top of [Setup](#setup/channel), press **Add another channel**. Google\'s page opens. Pick the other channel there and tick both boxes.',
      'Your channels are listed there by name and picture. Press **Its name and last line** to give each one its own name, last line and usual answers.',
      'One is the main one. It\'s already picked on Make and when you approve a video, and Trends uses its sign-in. Press **Make it the main one** on another to change that.',
      'Pick the channel on Make, so its name and last line are in the video. It\'s picked already when you approve. The approve button says the name. To send it to another channel after that, press **Take my approval back** and approve it again.',
      '**Take it off** removes one channel and keeps the others.'],
    more: 'A video never goes to another channel by itself. If its channel is signed out, it waits. All your channels share the 100 uploads and 100 searches a day that Google gives your project. If Google gives you the same channel again, or never shows the other one, open **Google doesn\'t show my other channel** at the top of Setup. It has the steps.' },
  ];
  const TROUBLE = [
    ['On another PC, EZSetup.bat can\'t get Node.js or ffmpeg', 'It tries Windows\' own installer, winget, and then the makers\' own sites. If neither works there: get the Windows installer that says LTS from nodejs.org and run it, download ffmpeg-release-essentials.zip from gyan.dev/ffmpeg/builds, and copy ffmpeg.exe and ffprobe.exe out of its bin folder into C:\\Program Files\\nodejs. Then open EZSetup.bat again. The full guide has it step by step.'],
['The page says the bot isn\'t running', 'It was quit, or its black window was closed. Double-click the icon on your desktop.'],
    ['I double-clicked and nothing opens', 'Give it a minute the first time. If something is wrong, a black window comes up and says what.'],
    ['My script isn\'t on the list', 'It has to be a .txt or .md file, right inside my-scripts and not in a folder in it. A file it can\'t read is on the list too, with the reason.'],
    ['The big button on Make is gone', 'Something is missing, like a voice or a key. The box in its place says what, with a button that takes you there.'],
    ['Gemini didn\'t answer', 'Google is busy or your free requests are used up. Wait a few minutes, or until tomorrow. Your own scripts work meanwhile.'],
    ['It found no page to take the facts from', 'On **Automatic**, news, money, health and law need one, and on **On** everything does. Press **Turn the fact check off and make it** in the red line at the top, and that same video is made with the choices it had. Or press **Paste a page** there.'],
    ['I don\'t want my videos fact checked', 'Set **Fact check** to **Off** on Make, on Trends or on Week. Nothing about a subject stops a video then. Without a page it\'s written as commentary, and its page says so beside **Approve**. The AI still may not make up prices, quotes, dates or events, but listen for mistakes before you approve. Your own numbers stay, also with the check on.'],
    ['The AI writer won\'t write about it', 'That\'s Google\'s AI saying no, not the bot, and the bot doesn\'t get round it. Press **Use My script** in the red line and write or paste the words yourself.'],
    ['It skipped a subject', 'With the fact check on **Automatic** or **On**, that\'s when it found too little on it or no page about it, or when the script would have been dull. On **Off** it skips nothing for that. The video\'s page says which ones and why. Press **Change it first** on that subject to have it made anyway, with your own take or a page.'],
    ['Hardly any real clips', 'Add the free Pixabay key in Setup. A scene with no clip that fits stays drawn, and that\'s on purpose.'],
    ['My recording has no sound', 'Pick another **Microphone** next to the record button. A phone that is linked as a camera often sends only the picture.'],
    ['It didn\'t hear my "hey AI"', 'Say it at the start of a sentence, a bit closer to the mic. You can also add it by hand on the list.'],
    ['It wrote down words I never said', 'It heard a video or music from another tab. Mute that, and record again.'],
    ['A video didn\'t finish', 'Open it under Videos. It says what went wrong and has a button to go on with it, or to make it again.'],
  ];
  // **a name** is shown bold, and [words](#page) goes to that page.
  const rich = (text) => text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(#[^)]+\))/).filter(Boolean).map((part) => { const bold = /^\*\*(.+)\*\*$/.exec(part); const link = /^\[(.+)\]\((#.+)\)$/.exec(part); return bold ? el('strong', { textContent: bold[1] }) : link ? el('a', { href: link[2], textContent: link[1] }) : part; });
  const home = $('page-howto'); const boxes = new Map();
  const topic = (t) => { const d = el('details', { className: 'how' }, el('summary', {}, el('strong', { textContent: t.title }), (t.needs || t.time) && el('span', { textContent: t.needs ?? t.time })), el('ol', {}, ...t.steps.map((s) => el('li', {}, el('p', {}, ...rich(s))))), t.more && el('p', { className: 'how-more' }, ...rich(t.more))); boxes.set(t.id, d); return d; };
  home.append(el('div', { className: 'head' }, el('h1', { textContent: 'How to use it' })),
    el('p', { className: 'how-say', textContent: 'Every video goes the same way: you start it, the bot makes it, you watch it and approve it, and only then it can go on YouTube. Press what you want to do.' }),
    el('div', { className: 'hows' }, ...TOPICS.map(topic)),
    el('h2', { textContent: 'When something goes wrong' }), el('dl', { className: 'trouble' }, ...TROUBLE.flatMap(([q, a]) => [el('dt', { textContent: q }), el('dd', {}, ...rich(a))])),
    el('p', { className: 'hint' }, 'Want to know more? ', el('a', { href: 'https://github.com/punkgenius84/after-dark-video-bot/blob/main/GUIDE.md', target: '_blank', rel: 'noreferrer', textContent: 'The full guide' }), ' explains every part.'));
  boxes.get('first').open = true;
  // #howto/shorts opens that one, so other pages can point at it.
  window.howTo = { open(id) { const box = boxes.get(id); if (!box) return; for (const [k, b] of boxes) b.open = k === id; box.scrollIntoView({ block: 'nearest' }); }, topics: TOPICS };
})();
