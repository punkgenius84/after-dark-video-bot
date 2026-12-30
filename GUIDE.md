# After Dark Video Bot: the full guide

Turns a script or a topic into a narrated video on your own PC, checks its figures against the sources, and uploads it to YouTube after you approve it. It works with no paid key.

You get a 1080p video (wide or a Short), captions, three thumbnails to pick from, a title, description and tags, and a file you can paste from if you'd rather upload by hand.

In this guide:
[Your PC](#what-your-pc-needs), [setup](#set-it-up-on-windows-11), [the Make page](#the-make-page), [your own voice](#use-your-own-voice), [scripts](#three-ways-to-get-a-script), [Trends](#let-trends-find-the-idea), [your week](#plan-your-week), [your own files](#use-your-own-pictures-and-videos), [hey AI](#say-hey-ai-while-you-talk), [YouTube](#connect-youtube), [before you approve](#before-you-approve), [Spanish subtitles](#spanish-subtitles), [Shorts](#cut-shorts-from-a-long-video), [your channel](#see-where-viewers-leave), [Discord](#post-new-videos-to-discord), [updates](#updates), [talking face](#add-a-talking-face-optional), [YouTube's rules](#youtubes-rules-that-matter-here), [commands and settings](#commands-and-settings), [fixing things](#if-something-goes-wrong)

## What your PC needs

| | Voice only (normal) | Paid face (HeyGen) | Free face (MuseTalk) |
|---|---|---|---|
| Windows | 11, 64-bit | 11, 64-bit | 11, 64-bit |
| Graphics card | none | none | NVIDIA, 4 GB or more. RTX 20, 30 or 40. **Not RTX 50** |
| Memory | 8 GB | 8 GB | 16 GB |
| Free disk | 2 GB, or 3 GB with your own voice | same as voice only | about 25 GB more |
| Internet | for setup, sources and uploads | also for every face | for setup |
| Cost | free | HeyGen prepaid, $5 at least | free |

Where these come from: a voice-only video used 1.2 GB of memory in the test. The 4 GB card is the smallest one MuseTalk's authors tried, and 8 GB or more is a safer pick. Its downloads alone are over 9 GB. The memory and disk rows for the free face are estimates, and nobody has run it with this bot on a real card yet. Real clips from the free sites take up to 3 GB more, and old ones go by themselves.

## Set it up on Windows 10 or 11

Windows 10 has to be version 1809 or later, and 64-bit.

Free space: about 1.5 GB while it installs, 700 MB after. Your own voice adds about 700 MB while it installs, 400 MB after. If C: is tight, read step 1 to the end first.

1. Extract the zip to a folder you'll keep, like `D:\video-bot`. If C: is tight, keep the big files on another drive: copy `.env.example` to `.env`, open it in Notepad, and take the `#` off the `MODELS_DIR` and `DATA_DIR` lines.
2. Double-click `EZSetup.bat`. If Node.js or ffmpeg is missing, it offers to install them. Both are free. Windows may ask if that is OK. Then it gets the packages, once.
3. The bot opens on **Setup**, in a window of its own. Type your channel's name, press **Get the free voices**, and you can make a video. The rest of that page is optional.
4. Press **Make**, then **My script**, pick **Quick test** and press **Make this video**. If you hear a voice, it all works.

### Windows can't find winget

`EZSetup.bat` gets Node.js and ffmpeg with winget, Windows' own installer. Some PCs don't have it, or have it and can't use it yet. Then `EZSetup.bat` sets winget up, and if that fails it gets both straight from their makers, [nodejs.org](https://nodejs.org) and [gyan.dev](https://www.gyan.dev/ffmpeg/builds/). You only press Y, and Yes when Windows asks. If that doesn't work either, do it by hand:

1. Open nodejs.org, download the Windows installer (.msi) that says LTS, and run it.
2. Open gyan.dev/ffmpeg/builds and download `ffmpeg-release-essentials.zip`. Right-click it and pick **Extract All**.
3. Open the new folder, then the one inside it, then `bin`. Copy `ffmpeg.exe` and `ffprobe.exe`.
4. Paste both into `C:\Program Files\nodejs`. Windows asks if that's OK. Press **Continue**.
5. Open `EZSetup.bat` again.

### Open it and close it

The black window is the bot itself. Leave it open while you use the bot. The first time, it also puts an **After Dark Video Bot** icon on your desktop and in the Start menu. From that icon the black window starts small, and it only comes up when something needs you.

The bot's page opens in Chrome or Edge, in a window without tabs. That window counts as another browser, so it asks for your microphone and camera once more. Would you rather have a tab in your own browser? Take the tick off **Open the bot in a window of its own** in Setup.

Closing that window doesn't close the bot. **Quit** at the top does. When it's in the middle of something, it asks:

- **Save and quit** keeps what is done: the script, the voice and the clips. Next time it offers to go on. Drawing the video starts over.
- **Quit now** drops only the video it is making. Finished videos and your recordings stay. A recording that you didn't make into a video yet is lost, and it tells you that first.
- **Keep working** goes back.

An upload that you stop goes on from where it was, and can't end up on your channel twice. A week that isn't finished goes on the next time you open the bot. The daily look at Trends needs the bot open. A video that is on YouTube with a time goes public by itself.

Next time, double-click the icon. If it's open already, only the page opens. Deleted the icon? **Setup** has a button that brings it back, under **Updates and the desktop icon**. `EZSetup.bat` works too.

## The Make page

New here? **How to** at the top of the page has the steps for each thing you can do.

There is a tab for each kind of video: **Trends**, **A topic**, **My script**, **My recording**, **Reaction** and **Voice over**. On the left you say what it's about, and on the right you pick the shape, length, voice, look, clips and music. Captions, sound effects and a talking face are under **More options**. If something is missing, like a voice or a key, a box says so in place of the button and takes you there. Then the choices below. Each one has a sample, and you see real frames of your own script before anything is made. **Start with these choices every time** keeps them.

### Looks

There are 32. Each has its own moving background, lettering, lists and scene changes. Press **All looks**, then **Big pictures and colors** to watch them move, in wide or Short.

- **Let the bot pick** is the normal way. It goes by what the script is about, and skips the looks of your last four videos. The log says why it picked one.
- Every look has three colors: background, main and second. Change them in the window with all looks, and press **Save my colors**. **Back to the look's own colors** undoes it. If a color would make words hard to read, the bot shifts it a little.
- Two videos in the same look still differ in small ways, and long scenes keep moving.

The names: Neural net, Circuit board, Terminal, Vault, Quantum waves, Market board, Newsroom, Big type, Comic, Night drive, Ink, Paper, Blueprint, Chalkboard, Magazine, Aurora, Meadow, Deep space, Control room, Cipher, Block chain, Case board, Engraved, Redacted, Night watch, Old map, Neon sign, Game day, Watercolor, Stained glass, Moving shapes and Speedway.

### Pick your opening

People decide in the first seconds if they stay. Tick **Let me pick the opening first**. The bot writes three first lines, each of another kind, like a question or the costliest mistake. Then it stops and waits. Press play to hear one, pick it, or type your own words. Only the first line and the first heading change.

This needs an AI writer. For a topic it's on until you untick it. For your own script it's off, because it sends your script to the writer. Finished, and another first line would be better? Press **Try another opening** on the video's page. It becomes a new draft, and the old one stays.

### Music, effects and captions

Every video gets background music that drops when the voice talks, small sound effects, and captions that light up word by word. Music is under **Music and songs**, the rest under **More options**:

- **Music:** Pick for me goes by the script. Or pick one: Night Shift (calm), Paper Trail (curious), Under Watch (tense), Live Wire (tech), Open Road (upbeat), Deep Water (serious), or no music. Press play to hear a sample. The songs are written on your PC, new for each video, so there's nothing to pay and no credit to give.
- **A song of your own:** WAV, MP3, M4A, FLAC or OGG, up to 150 MB. Tick that you may use it, and type the credit line if it needs one. That line then goes in the description.
- **Captions:** Pop, Marker, Big words, Sing along, Match the look, Clean or None. YouTube gets its own caption file in every case.

A copyright claim on the bot's music isn't likely, but it can happen by mistake. `sound-credits.txt` in the video's folder says where the music came from and what to answer.

### Real footage

For each part of your script the bot finds a free video clip, cuts it to the voice, and puts it on the whole screen, behind the words, or in a frame.

1. Open **Setup** and go to **Real footage**. [Create a free Pixabay account](https://pixabay.com), or sign in if you have one. Then [open the page that shows your key](https://pixabay.com/api/docs/). If it says "Please login", sign in and open that link again. Copy the key from the box beside the word key, paste it in Setup and press **Test and save**. Pexels isn't giving out new keys right now, but an old one works too. Without a key it still finds some clips at NASA, the Internet Archive and Wikimedia Commons.
2. On **Make**, pick your script and press **Find footage now**. Press a shot to see its clip, take another, type other search words, use your own file, or take it out.
3. If you skip this, the clips are found while the video is made. On a finished video you can swap them, and it becomes a new draft.

If nothing fits or a site is down, that scene stays drawn. The credits go in the description by themselves. In a story about a crime or a scam, clips with people or company names are left out, because a clip should never make somebody look guilty. Watch the video for that before you approve it. **Off, graphics only** turns clips off.

It can't take clips from YouTube, and it won't.

### Shape, length and voice

**Wide** is a normal video: about 3 minutes, about 6, or a little over 8. YouTube allows ads in the middle of a video from 8 minutes on. **Short** is upright: 30, 60 or 90 seconds, or just under 3 minutes, which is the most a Short can be. A Short longer than a minute gets blocked when somebody else's claimed music or video is in it. The length is for scripts the bot writes. If there isn't enough to say, it's shorter and not padded. Your own script is as long as its words. There are 13 free voices, and [your own](#use-your-own-voice).

### Change it, or delete it

Every video has **Change it** and **Delete**, on its page and under **Videos**, at every stage.

**Change it** opens Make with what the video was made with. Keep its words and pick another look, voice, length or shape, type other words, or have it written new. It becomes a new video, and the old one stays until you delete it. With a recording of yours, it opens your "hey AI" list again.

It can't change a Short that was cut from a longer video, so change the long one. It also can't change a video that is on its way to YouTube, a recording that is on YouTube already, or one whose script or recording was deleted. Take your approval back first when you approved a recording.

### The skin of the app

**Setup** has 80 skins for these pages, five of each kind. Player, Hi-Fi, Car & portable, Y2K, Worlds and Machines look like old music players and real gear. Tech, Hacker, Science, Space, After Dark, Crypto, Retro, Garage, Outdoors and Clean are flatter. They don't change your videos.

## Use your own voice

Open **Setup** and find **Your own voice**.

1. Read the paragraph on the page out loud and press **Record**. Talk like you talk to a friend, close to the mic, in a quiet room, with your usual ups and downs. The bar and the line under it say if you're too quiet or too loud.
2. Or record on your phone, send yourself the file and press **Choose the file**. Many PC mics, and the noise removal in Windows, make a voice sound boxy, and the copy repeats that. The page warns you when it hears it.
3. Listen, tick the box that says it is your voice, and press **Use this recording**. The first time it downloads 367 MB. It copies from 20 seconds of the recording, the best part it finds, or from the second you type.
4. Press **Hear your copied voice**. The buttons beside it move the pitch. **Closest to you** is the better copy, **Quicker** takes about two thirds of the time. Not like you? Record it again.
5. Pick **My own voice** when you make a video. Press **Start with these choices every time** to keep it.

The recording and the copy stay in `data\my-voice`. **Delete my voice from this PC** removes them. A copied voice sometimes misreads, so each line is transcribed and spoken again if it's wrong. Lines that may still be off by a word are listed for you to listen to. If a line won't come out right, the job stops. It never swaps in another voice. All that listening takes time: a 90-second video took about 9 minutes to speak in the test.

Only copy a voice whose owner said yes.

## Three ways to get a script

- **Write it.** On **My script**, press **Paste a script**, or drop a .txt file in the folder. Plain text is fine, see [below](#plain-text-from-notepad). No key needed.
- **Give it a topic**, or let [Trends](#let-trends-find-the-idea) find one. Both need a free Gemini key, below.
- **Ask Claude Code.** Open the bot's folder in Claude Code and ask for a video on your topic. It researches, writes the script file and makes the draft. A hook stops it from approving or uploading.

### Put your Gemini key in

Open **Setup** and find **The AI writer**. The links are there too.

1. [Sign in to Google](https://accounts.google.com), or create a free Google account there. The one you use for YouTube is fine.
2. [Open the page that makes the key](https://aistudio.google.com/apikey). It only works after step 1. The first time, Google asks you to agree to its terms. If you end up on another page after that, open this link again.
3. If a key is already on that page, copy that one. If not, press **Create API key** and copy the new one. Paste it in Setup and press **Test and save**.

The key goes in the file `.env` on this PC and is never shown again. Don't paste it into a chat, a script or GitHub. Google sets the free limits and may use what you send on the free tier to improve its products. If you turned on billing for the key's Google project, Google charges for what it uses.

For **A topic** it writes from the pages you name, or looks on Wikipedia. An everyday subject, like fixing a sink, can also be written from what the AI knows. [The fact check](#the-fact-check) setting decides that, and with it off any subject can. Good sources make good scripts, so name them, and type your own take.

What you type in **Your take on it** is yours. A price, a prediction, a date or a quote in it is said the way you typed it, as your opinion, and is never taken out. A title that hooks, like "A coin to $1,000", keeps its words and its number, and the video explains what it would take.

It first plans what the video has to say, then writes it, then edits it hard. If stiff lines are left, it reads the script once more as if out loud. Then it checks the facts again. That takes three to five free requests in all. A script you wrote yourself is never changed.

If Gemini doesn't answer, the page says why: too busy, your free requests are used up for now, a key it didn't accept, or no internet. Nothing is made up in its place.

It asks Google's best free models first. They have few free requests a day, so when those run out a simpler model writes the script. The video's page says so, and you can make it again the next day.

The same from a command window:

```
node cli.js make --topic "How solar panels work" --angle "What to ask before you buy" --source https://...
node cli.js topic add "Why bread rises" --angle "The mistake most beginners make"
node cli.js topic add "How tides work" --angle "Explained with one bathtub"
node cli.js next
```

`topic add` fills a list and `next` drafts the next one on it.

Ollama works too, with no key and nothing leaving your PC. On 16 GB without a graphics card it is slow, and small models write weaker scripts.

### Plain text from Notepad

Any .txt or .md file in `my-scripts` shows up under **My script** by itself, however Notepad saved it. The bot never changes your words. It only cuts them into parts:

- A blank line starts a new part. Long blocks are cut between two sentences, and very short ones go together.
- A short first line is the title. Without one, the file's name is.
- A few lines that start with a dash or a number also show up as a list.
- Lines like "Scene 1", "[music]", "VISUAL: ..." or "NARRATOR:" aren't read out loud. The page lists every line it left out.
- A line with a web address, like "Source: https://...", goes to the fact check.

You see the parts before anything is made. **Change the parts** lets you type other words, join two parts or cut one, and your file stays as it is. A Word file or a PDF has to become text first: copy the words and paste them.

### The script format

This is for when you want to say exactly what is on the screen. `my-scripts/sim-swap.md` is an example.

```
title: What the video is called
description: Two or three sentences.
tags: first tag, second tag
thumbnail: Two to five words
source: Name of the page | https://...
note: A figure you checked yourself, with the page number

## Heading on screen
[steps]
[icon] phone
- First thing on screen
- Second thing
What the voice says. Bullets show up when the voice gets to them.
```

Scene kinds: `[title]`, `[points]`, `[steps]`, `[number] $17.4 million | what it is`, `[compare] Left | Right` with `- left | right` lines, `[quote] Who said it`, `[image] picture.jpg` or `[clip] video.mp4` (beside the script), `[statement]`, `[end]`, and `[source]` and `[chart]`, below. In a `[points]` scene, start a line with `- (x)` for a red cross, `- (!)` for a warning or `- (ok)` for a check. Without one it gets a plain dot. Add `[face]` for a talking face.
Icons: phone, sim, lock, shield, key, warning, money, chat, person, globe, clock, chart, bulb, tool, search, check.

### Show the real page, or a chart

```
source: FTC, grandkid scams (November 18, 2026) | https://consumer.ftc.gov/...
source: FBI, 2025 Internet Crime Report, page 4 | https://www.ic3.gov/...

## Straight from the FTC
[source] 1 | the exact words on that page
What the voice says here.

## Losses keep climbing
[chart] bar | Losses reported to the FBI
[from] 2
- 2024 | $16.6 billion
- 2025 | $20.9 billion
What the voice says here.
```

**`[source]`** opens your source in the Edge or Chrome that is on your PC, zooms in on the words you name, and marks them. `1` is the first `source:` line. It works for US government sites. For any other site it shows a quote with the site's name, because the page belongs to somebody. If a site is yours, or you have its OK, add it to `pageSites` in `config/settings.json`, like `"pageSites": ["example.com"]`. If the words aren't on the page, the job stops before anything is spoken.

**`[chart]`** can be:

- `bar` or `line`, with `- label | number` lines, or a CSV file beside the script: `[chart] line | Reports a month | reports.csv`
- `share | How people paid`, for parts of a whole
- `number | $5 million | lost by its victims`
- `price | Bitcoin | 90 days`, for real daily prices of up to 3 coins, from 7 days to 2 years. It needs internet. Prices start on March 6, 2024.

`[from]` says whose numbers they are: the number of a `source:` line, or words. The AI writer uses pages and charts by itself when the sources have what it takes.

## Let Trends find the idea

This needs the [YouTube sign-in](#connect-youtube) and an AI writer. Both are free.

1. Open **Make**, then **Trends**. It starts with topics from your own channel's keywords, or tap a few ideas. Two or three words work best, and 8 topics is the most.
2. Press **Look now**. Each card says in plain words what people are watching, with the views and subscribers as YouTube gives them. Videos in other languages are left out.
3. Press **Pick one and make it**, and the bot takes the best one you haven't covered. Or open a card, change the subject, your take, the look or the length, and press **Make this video**.

Then it finds news pages from the last month, or the last 90 days for an everyday subject. It adds Wikipedia for background, writes a new script with a matching energy, and makes a draft with three thumbnails. It says how many pages it found.

If it finds none, an everyday subject can be written without a page, and with the fact check off any subject can. For anything else, **Pick one and make it** goes on down your list, up to 8 subjects, and so does the daily draft. If you picked the subject yourself, it stops and says so. One button then turns the fact check off and makes it, and another takes you to the box for a page. How strict it is about this is up to you, with [the fact check](#the-fact-check) under the big button.

**Three lists.** The buttons at the top switch between them.

- **Your topics** is the list above.
- **Top videos** is what was watched most in the last three days across eight wide subjects, like news, money, science and how-to. YouTube has no list of the top of everything, so the bot searches each subject and sorts by views. YouTube's own charts for gaming, movies and music are apart. Songs, trailers and match clips are only to watch. A look uses up to eight of the day's searches, so the bot keeps it for some hours.
- **Hot on Google** is what people search for right now, about how many times, with the news behind it. Beside it are YouTube videos on the same thing, with their views. Below that are the words people typed on YouTube to find your own videos. A new channel has few of those.

**Build it like theirs.** Press **Change it first** on a card. It shows how that video opens, the order of its parts, its pace, how it ends and what it covers. Change any line, and the writer follows yours exactly. That comes from the video's title, length, chapters and description.

Its transcript shows a lot more. YouTube's rules don't let a program get it, but you can copy it:

1. Press **Get closer with its transcript**. The video opens on YouTube.
2. Under the video, press **Show transcript**. Click into it, mark all of it and copy it.
3. Go back to the bot. It picks it up by itself, and says how many words it took. If your browser says no, paste it in the box.

The bot deletes the transcript when the script is written, or after a day. Your video still gets its own words and its own facts: nine words in a row from theirs are sent back to be written again.

**Make it sound like your channel.** Open that box on Trends and fill in what you want: what your channel is about, what you think, and how you talk. Trends that don't belong to your channel get passed over. When one of your views fits the subject, the video stands on it, with your numbers as you typed them. Blank is fine too.

With the fact check on **Automatic** or **On**, the bot also passes over a subject when it finds too little on it, or when the script would be dull. The video's page lists those, with the reason. On **Off** it passes over nothing for that. A subject you pick yourself is always made.

- **It never copies.** Not the title, the words, the picture or a clip. Words from a trending title are caught before they get into yours. It also doesn't watch the video, because YouTube's rules for programs don't allow that, and it leaves comments alone for the same reason. What it knows comes from the title, the length, the description and the transcript you copy.
- **A claim stays a claim.** If a trend is somebody's prediction or accusation, the script says who says so.
- **A topic that is really one video's title** finds only that video. The page tells you, and offers wider words.
- **Got your own idea?** Saw something on TikTok? Type it in a few words and it gets made the same way. TikTok doesn't let a program like this read it.
- **By itself:** tick **Look by itself once a day** to fill the list after 7 in the morning, and **Also make one draft a day by itself** if you want that too. It uses free tools only and never uploads. The bot has to be open.
- A look uses one of 100 free searches a day for each topic. The page shows how many are left. What it read is deleted after 7 days.

Add your own take when you can. YouTube doesn't pay for videos that only copy others.

## Plan your week

1. Open **Week** and pick the days, up to 7, and the time each video should go public.
2. Type your ideas, add your own scripts, or let Trends fill it. Each day gets another subject, another look and another way of telling it.
3. Look the whole plan over. Swap, change or drop any day. Add your own take, because that's what makes it yours, and YouTube wants to see that.
4. Press **Make all**. The bot makes one draft after another. Leave its window open and the PC awake. If the PC restarts, open the bot again and it goes on.
5. Watch each one and approve it. Its day and time are filled in when you pick **Everyone**. Then press **Upload**, and YouTube makes it public on time.

When your free Gemini requests run out, it waits and says until when. Your own scripts go on meanwhile. A paid writer or voice never runs for a whole week. Three failures in a row that aren't about the subject pause the week.

## Use your own pictures and videos

On the Make page, drop files into **Your pictures and videos**. JPG, PNG, WebP, GIF (its first picture), HEIC from an iPhone, MP4, MOV and WebM all work. A picture can be 60 MB and a video 2 GB. They stay on this PC, in `data/media`.

Tick the ones for this video and they are spread over the scenes in order. Or drag one onto a scene, or press it and pick the scene from the list. The words of that scene are still spoken and captioned. Your script file isn't changed. For each file you choose whether it fills the frame or shows whole. For a video you also choose where it starts and ends, whether its own sound is off, low or on, and what happens when it is shorter than the words.

**Voice over** has its own tab. Pick one video, type what your voice says (a blank line is a one second pause) or use a script, and the whole video is the picture.

Only use pictures and videos you made or have the right to use. A realistic AI-made one still needs your Yes to YouTube's question when you approve.

Commands: `node cli.js make --script my-scripts/x.md --media photo.jpg --media 3:clip.mp4` puts the clip on scene 3. `node cli.js make --over-video trip.mp4 --script words.txt --title "My trip"` talks over a video. To make an older video again with the same files, give `--media` the `media.json` in its folder.

## React to a video

The tab **Reaction** on Make puts a video and a recording of you in one picture.

1. Pick the video, or drop it in. It has to be a file on your PC. The bot doesn't download from YouTube, because YouTube's rules don't let programs do that. Ask the maker for the file.
2. Press **Record my reaction**. The video plays right there while your camera and microphone record. Put headphones on, or the video's sound ends up in your recording too. Press **Pause the video** when you want to say more, and go on when you're done. The finished video stops at the same places.
3. Place yourself. Drag yourself anywhere in the picture, or use the corner buttons or the arrow keys. **Next to it** (in a Short **Under it**) covers nothing. **Only me** and **Only the video** are there too.
4. Would you cover something later on? Go to that moment and press **Move me from here on**. From there you stand somewhere else.
5. Choose how loud the video is. **On, softer when I talk** turns it down by itself while you speak.
6. Press **Make this video**. The draft waits for your approval, like any other. **Change it** opens the same page again with both videos still there.

You can also record yourself with your phone first and drop that file in. Then you say once where the video starts in it. A recording can be 30 minutes at most, and it needs at least 4 seconds.

**About copyright.** A reaction can be fair use when you really add something: you stop it, talk about it, explain it, disagree with it. Nobody can promise that, and a computer can still put a claim on it. YouTube also doesn't pay for videos that mostly play somebody else's work. So use only what you need, and talk a lot. Music in the video gets claimed the fastest. A name and a link to the maker go in the description if you fill them in. That's good manners and no protection.

Shorts can't be cut from a reaction yet. Command: `node cli.js react me.mp4 their.mp4`.

## Say "hey AI" while you talk

Record yourself, and when you want something on the screen, ask for it out loud: "Hey AI, show the law on wire fraud." The bot cuts those words out and puts that law on the screen right there. The rest is you, in your own voice.

1. Press **Make** and pick **My recording**.
2. Press **Record my voice** or **Record with my camera**, or drop in a file from your phone. The first time it downloads about 300 MB so it can hear you. After that it listens on this PC, and your recording never leaves it.
3. Talk like you normally do. To ask for something, say "hey AI", say what you want, then wait a second and go on.
4. Press **Listen to it**. The bot listens and shows you everything it heard, with a picture of each thing it found.
5. Look it over. Change one, take it out, or add something at any line you like. Every law waits for your yes, because a wrong law on the screen is worse than none.
6. Press **Make the video**. It's a draft like any other, and nothing is uploaded until you approve it.

You can say:

| Say "hey AI" and then | What you get |
|---|---|
| find the law on that and put it on screen | up to three laws that may fit what you just said, for you to pick from |
| show the law on wire fraud | the same, for a subject you name |
| show 18 USC 1343 | that federal law, with its own words |
| show Florida statute 817.034 | that Florida law |
| give me a chart for BTC on December 15th 2023, daily | real daily prices around that day, with the day marked |
| show a chart of XRP for the last 90 days | a price chart up to now |
| show a clip of the ocean at night | a free video clip |
| show a picture of the White House | a free picture |
| put the number 16.6 billion on screen | one big number |
| show the FTC page on gift cards | the real page of that agency |
| show the words never share your seed phrase | your words in big letters |
| put my picture called truck here | a file you added on **Make**, by its name |

Add "full screen", "on the left", "on the right" or "for five seconds" to say how it shows.

**With a video of you,** the bot finds your face and puts things beside you. Nothing goes over your face or over anybody else in the picture, unless you ask for full screen. When there's no room beside you, the screen is split: you on one side, the thing you asked for on the other. Sit a bit to one side if you want bigger pictures.

**Typed works too.** In a script, write it as a sentence of its own, like `Hey AI, show a clip of an old phone.` The voice never reads it out. On a finished video you can press **Add something with "hey AI"** and pick a line. The old version stays until the new one is made.

Good to know:

- It hears English only.
- If it isn't sure that you meant it, it asks and keeps your words in. If it cut too much or too little, tap the last word of your request.
- When it can't find the real thing, it says so and leaves it out. It never puts in something made up.
- Laws come from the official federal site and from the Florida Senate's site. Other states aren't in yet. It shows the law, it doesn't give legal advice.
- Daily prices from March 6, 2024 on come from the free price list. For Bitcoin and Ethereum back to June 2021 the bot works them out from trades recorded on the Ethereum network: the last one of each day, in UTC. So they can differ a little from the price site you know. For any other coin, or older days, choose a price file of your own on the list.
- Clips follow the rules of [real footage](#real-footage): nothing from YouTube, and nobody's face beside a story about a crime. Your own files are always fine.
- A number you ask for goes through the fact check like any other.

Command: `node cli.js talk "C:\Videos\me.mp4"` lists what it heard, and `node cli.js asked ID` makes the video.

## Connect YouTube

You can skip this and upload the files by hand from the video's folder. `paste-into-youtube.txt` has the text.

Open **Setup** and find **YouTube**. It has the links in order.

1. Make a new Google project, and turn on **YouTube Data API v3** and **YouTube Analytics API**.
2. Set up the sign-in. Google calls this kind Personal mode. It is for apps only you use, it works with both YouTube permissions, and sign-ins don't run out after 7 days. Google lets you choose it once per project, so use a new one. Pick **Desktop app** and press **Download JSON** before you close that window, because Google never shows the full secret again. If you can't use Personal mode, use the normal setup (External, Testing, add yourself as a test user), also with a Desktop app client. There you sign in again every 7 days.
3. Drop the file on the page. It is saved in the `config` folder.
4. Press **Sign in to YouTube** and tick both boxes on Google's page.

### More than one channel

At the top of **Setup**, under **Your channel**, press **Add another channel** and pick the other channel on Google's page. Your channels are listed there by name and picture. With one channel, none of this shows.

- **Each has its own words.** Press **Its name and last line** beside a channel, and the form below holds that one's name, its line on the last screen and its two usual answers. A new channel starts with its name on YouTube.
- **You pick the channel on Make and in Week,** so the right name and last line are in the video. That channel is already picked when you approve it, and the button says its name. Send it to another one, and the page reminds you which one it was made for.
- **The main one** is already picked until you pick another, and Trends uses its sign-in. Your first channel is the main one until you press **Make it the main one** on another.
- **A video stays with its channel.** The approval, the upload, the thumbnail, the captions, the Spanish and the numbers all use the channel you approved it for. If that one is signed out, the bot stops and says so. It never picks another one. To change the channel, take your approval back and approve again.
- **They share one Google project,** so also what Google allows it: 100 uploads and 100 searches a day for all channels together. YouTube has its own daily limit for each channel too, and doesn't say how high it is.
- **Right before an upload** the bot asks YouTube which channel the sign-in belongs to. If it isn't the one you approved the video for, nothing is sent.
- **Google gives back the same channel, or never shows the other one?** A project in Personal mode lets in only the Google account that made it. A second channel under the same Google account often has an account of its own, called a Brand Account, so that is the likely reason. Google does say that a project in Testing can let in a Brand Account that one of its test users manages. Open **Google doesn't show my other channel** in Setup for the steps: a new project, External, with your own address as a test user. The channels you have stay signed in with the file they came with. The price is that Google ends sign-ins of a project in Testing after 7 days.
- **One project in the end.** YouTube's rules want one Google project for one app. So once the new one works, sign in again to your first channel too. It moves to the new project, and the old file is put aside.
- **Take it off** ends the sign-in of one channel and deletes its saved numbers. Google can end the sign-in of other channels under the same Google account with it. The bot checks right away and says which ones need you to sign in again.
- **What all channels share:** your voice, the looks, your topics and what you wrote in "Make it sound like your channel".

Commands: `node cli.js signin --add`, `node cli.js channels`, and `--channel "NAME"` when you make or approve a video.

To disconnect, press **Disconnect YouTube from this PC** in Setup. It ends the permission at Google and deletes the sign-in, your saved numbers and the Trends list. Your videos stay. You can also end it on [Google's security page](https://security.google.com/settings/security/permissions).

## Before you approve

Open the video under **Videos** and watch it.

### The fact check

It compares every figure in the script with the text of your sources. "$17.4 million" passes if a source says $17,366,758. A figure in no source, a source that won't open, "studies show" and made-up experience are all flagged, and you can't approve until you confirm that you checked them.

The video's page marks each line: ✓ is backed, ≈ is backed only in part, and ! isn't. In part means the page has the figure but maybe about something else, or has only the date of that line. That is for you to read, and it holds nothing up.

It can't judge a sentence with no figure in it. Read those yourself.

You choose how strict it is, on **Make** above **What it says**, or on **Trends** under the big button. It's one setting for every video, also for **Pick one and make it** and the daily draft, and it's saved as soon as you press it.

- **Automatic** is the standard. An everyday subject, like fixing a sink, can be written without a page. Then the script has no figures, prices, quotes or studies. News, money, health, law, crime, real people and products, and anything risky, like wiring or gas, need one. When it stops a video over that, one button makes it anyway.
- **On:** every subject needs a page. Without one it stops.
- **Off:** nothing about a subject or a script stops, skips or drops a video: not news, money or health, and not a missing page. Without a page it's written as commentary: opinion, explaining, questions and what it would take. The video's page still says how many figures aren't backed by a page.

A video written without a page says so beside **Approve**. Nothing in it was compared with a page, so listen for anything that sounds wrong.

Two things are the same on all three:

- **What you type yourself stays,** with your prices, predictions, dates and quotes as you typed them. It's said as your opinion.
- **The AI may not make things up:** no price, quote, date or event of its own. It can still get something wrong, so watch the video before you approve it. For a coin it gets the real daily prices.

When a video stops over the fact check, the red line at the top has the button **Turn the fact check off and make it**. It starts that same video again with every choice it had, and the check stays off until you change it. A day in your week has the same button.

### The boring check

It lists spots that may lose viewers: a slow opening, a stretch where nothing new comes on screen, a line that drags, the same point twice, too much on one screen. Each has a fix, and pressing it takes you there. Leave out what you don't agree with. It's advice, and it can't know how many people will watch. With a Gemini key you can ask for a second opinion on the wording. That sends the script to Google.

### Spanish subtitles

1. Open a finished video and go to **Spanish subtitles**.
2. Pick who writes them. **Gemini** writes better Spanish and sends the words to Google. **The translator on this PC** sends nothing, and needs more fixing.
3. Press **Write the Spanish subtitles**. Read them, or let somebody who speaks Spanish read them. Marked lines don't match the English.
4. Press **Approve the Spanish**. It goes up with the video.

A video that is already on YouTube works too. Then the button is **Approve and send to YouTube**. Once it's on, new videos get their Spanish by themselves, and it still waits for your yes. YouTube gives each project a number of free units a day. If they run out, the Spanish waits and the page says to try again tomorrow. The video itself is up.

### Approve and upload

Pick one of the three thumbnails, type other words, or use a picture of yours. The bot picks the three by the words, the title and the script, so other words can bring other pictures. Don't want words on it? Take the tick off **Put words on it**. Answer YouTube's three questions, press **Approve**, and press **Upload to YouTube**. It uploads as private unless you pick something else. If you set a publish time, YouTube publishes it then, even with your PC off.

Changed your mind before you upload? Press **Take my approval back**, change it, and approve it again. No YouTube connected? Then the page says how to upload it yourself, with buttons that copy the title, the description and the tags.

**A thumbnail picture made for your video.** The bot has 26 ready-made pictures. When none of them is about your video, like bread or a lost dog, it can have a new one made by AI. That needs a free Cloudflare key, in **Setup** under **Thumbnails made for your video**:

1. [Create a free Cloudflare account](https://dash.cloudflare.com/sign-up), or [sign in](https://dash.cloudflare.com/login) if you have one. Cloudflare may send you an e-mail to confirm your address. Once you see your Cloudflare dashboard, go on.
2. [Open the page that makes the key](https://dash.cloudflare.com/?to=/:account/ai/workers-ai). It only works after step 1. If it shows a sign-in page, sign in and open this link again.
3. On that page press **Use REST API**, then **Create a Workers AI API Token**, then **Create API Token**, then **Copy API Token**. Paste it in the box **API token** in Setup.
4. On the same page, copy the **Account ID**. Paste it in the box **Account ID** in Setup and press **Test and save**.

From then on it happens by itself when nothing fits. **Make a new picture with AI** on the video's page makes one any time, and each press gives another. About 7 good pictures a day are free, then a few simpler ones, and then it stops until midnight UTC. Nothing is charged. It's told not to draw people, words or logos. Look at the picture before you approve it, since AI gets things wrong. YouTube's help page says that using AI to make a thumbnail doesn't need its AI label. The video itself is another matter, and that is one of the three questions.

Your own thumbnails work once you [verify your phone with YouTube](https://www.youtube.com/verify). If one didn't go up, the video's page says so and has a button to send only that again. If an upload stops, press the button again and it carries on where it was.

## Cut Shorts from a long video

1. Open a finished wide video and go to **Shorts from this video**. The bot suggests parts of about half a minute to a minute that make sense alone.
2. Play a part. Change its first or last line, the title or the words under it, or press **Add a part myself**.
3. Press **Make**. Each part is drawn again in the tall shape, with its own music and captions.

Every Short waits for your approval, like any video. After you upload one, its page shows how to link it to the full video. YouTube only lets you do that by hand, in YouTube Studio, and your account needs advanced features. A **Voice over a video** can't be cut this way.

## See where viewers leave

Once a video from here is on YouTube, press **Get my numbers** under **Videos**. For each one you see YouTube's own line of who is still watching, the places where it falls the most, what the voice said at that moment, and what was on the screen. YouTube draws the line when enough people watched, often after a few days.

Under it is what to do more and less of. That is the bot's own advice, by plain rules. It speaks up only when your videos agree with each other, so it takes a few videos with 100 views or more. Press **Use this for my next videos**, and the AI writer reads that line before each script. You can add your own lines, up to 8. Your numbers stay on this PC and go to no AI writer, and the ones over 30 days old are deleted.

## Send a Short to other places

Every finished Short has **Send it to other places** on its page. There are two ways.

**X, by hand.** No account beside X, no key. **Open X with these words** opens a new post with your words in it, and **Show me the file** opens the folder with the file picked. Drag it into the post and press Post yourself. X doesn't allow programs to press its buttons, so the bot doesn't. X shows free accounts a limit of 2 minutes and 20 seconds for a video.

**Through Buffer.** [Buffer](https://buffer.com) is a service that posts for you to X, TikTok, Instagram, Facebook, Threads, LinkedIn and Bluesky. Its free plan takes 3 accounts. This is off until you turn it on:

1. Make an account at Buffer and connect your accounts there. You agree to its rules yourself, and you have to be 18.
2. Make a key on [its key page](https://publish.buffer.com/settings/api), with every permission ticked. Pick 1 year. If you leave it, the key ends after 30 days.
3. In Setup, open **Other places for your Shorts**, paste the key and press **Test and save**.

Then, on the page of a Short: tick the places, change the words, answer if the post should say it was made with AI, and press **Send it now**. It goes out right away and everyone can see it. The bot doesn't send anything by itself, also not after you approve a video for YouTube.

The same video goes to the same account once. When Buffer's answer gets lost, the page says **Not sure if it arrived** and asks you to look. It never tries again by itself. To take a post down, delete it on that site.

What Buffer can't do: an Instagram account has to be a business or creator account, and a Facebook page works but a group or your own profile doesn't. A Short over 90 seconds goes to Facebook as a normal video.

## Post new videos to Discord

Open **Setup** and find **Post to Discord**. You need to be able to manage webhooks on that server.

1. In Discord: **Server Settings**, **Integrations**, **Webhooks**, **New Webhook**. Click it and pick the channel.
2. Press **Copy Webhook URL**, paste it in Setup and press **Save and turn on**. It checks the address without posting anything. **Send a test message** does post one.

The bot asks YouTube every 10 minutes, while its window is open, which of your videos are public. Each one is posted once, with its title and link. Private and unlisted videos are never posted, and a scheduled one only after it's out. Videos that were public before you turned it on are skipped. If Discord's answer gets lost, the bot asks you if the post is there and doesn't guess.

Anyone who has the webhook address can post in that channel. It is kept in `.env` and never shown again.

## Updates

The bot looks for a new version when you open it, and every hour while it's open. When there is one, it downloads it, checks it against the maker's public key, tries it, puts it in and starts again by itself. A line at the top of the page says what's happening. Your keys, voice, sign-in, own scripts, videos, downloads and settings stay.

- **It never gets in your way.** It starts again by itself only in the first minutes after you opened it, with nothing running and nothing typed or recorded. At any other time the new version waits. It goes in the next time you open the bot, or when you press **Put it in now** at the top.
- **It tries each version once.** If a download or a check goes wrong, if the version doesn't start, or if you went back from it, it never puts that one in by itself again. The **Update** button in Setup still can. A newer version goes in by itself again.
- **Turning it off:** in Setup, under **Updates and the desktop icon**, take the tick off **Put new versions in by itself**. Then a line at the top tells you about a new version, once a day at most, and you press **Update**. Without the tick for looking, it does neither.
- **No internet?** The bot opens as always.

- If the new version doesn't start on your PC, the old one comes back by itself. To go back yourself, press **Go back to version ...** in Setup, or close the bot and open `Undo last update.bat`.
- If you changed one of the example scripts, yours stays. If you changed a file of the program, it is replaced, and your copy goes in `.update\changed-by-you`.
- **By hand:** close the black window, unzip the new version somewhere else, copy everything in its folder over your folder and choose **Replace**. Then open `EZSetup.bat`. It gets any new parts by itself.
- Coming from 2.4 or older? Those have no Update button, so do it by hand this once.

Every release is signed. By itself or with the button, the bot only takes an update that carries the maker's signature, so a changed or fake download is refused.

## Add a talking face (optional)

Voice only is the normal way, and nothing here is needed for it. Turn a face on for one video with **Talking face** in the dashboard or `--face local` or `--face heygen`.

First add your face: `node cli.js my-face "C:\path\to\me.jpg" --mine yes`. Only use your own face, or one whose owner said yes. A photo works for both ways. For the free one, a short video of you looking at the camera with your mouth closed looks more alive. `node cli.js my-face forget` deletes it.

In a script, `[face]` on its own line gives a scene a face. Beside `[points]`, `[steps]` or another kind it sits in a round window. With nothing else it fills the screen. If you mark none, the first and last scene get one. With the face turned off, the same script still works as voice only.

`[clip] me.mp4` plays a video you filmed, from the scripts folder, under the narration. It needs no AI and costs nothing.

### Free, on your own graphics card

This uses [MuseTalk](https://github.com/TMElyralab/MuseTalk). It needs an NVIDIA card with 4 GB or more, from the RTX 20, 30 or 40 series. RTX 50 cards don't work: they need PyTorch 2.7 or newer, and MuseTalk's own steps install 2.0.1. The bot checks your card before it starts. Its authors needed about 5 minutes for 8 seconds on a 4 GB laptop card.

1. `winget install Git.Git` and `winget install Anaconda.Miniconda3`
2. Open **Anaconda Prompt**, go to a drive with 25 GB free, and run its authors' steps one at a time:
   ```
   git clone https://github.com/TMElyralab/MuseTalk
   cd MuseTalk
   conda create -n MuseTalk python=3.10
   conda activate MuseTalk
   pip install torch==2.0.1 torchvision==0.15.2 torchaudio==2.0.2 --index-url https://download.pytorch.org/whl/cu118
   pip install -r requirements.txt
   pip install --no-cache-dir -U openmim
   mim install mmengine
   mim install "mmcv==2.0.1"
   mim install "mmdet==3.1.0"
   mim install "mmpose==1.1.0"
   ```
3. Open `download_weights.bat` in Notepad and delete the line that starts with `set HF_ENDPOINT`. It sends the downloads through a mirror site that Hugging Face doesn't run. Save it and run it.
4. In `.env`, set `MUSETALK_DIR` to that folder and `MUSETALK_PYTHON` to the `python.exe` that `where python` shows first in that window.
5. `node cli.js doctor` says **ready** beside Free talking face.

License: the code is MIT and its authors say you may earn from the videos. The same page also says to ask the makers of its training data, HDTF, about commercial use. HDTF's own page puts that data under CC BY 4.0, which allows it.

### Paid, with HeyGen

This works on any PC. HeyGen's API is prepaid, $5 at least, and separate from its website plans.

1. Make a key at HeyGen's API page (platform.heygen.com/api-keys) and put it after `HEYGEN_API_KEY=` in `.env`.
2. Make a video with **HeyGen, paid** picked. The voice is made first. Then you see the price, and nothing is spent until you press the button that names it.

HeyGen's prices for each minute of face, read December 27, 2026: $2.31 from a photo, $0.60 from a video avatar you made at HeyGen (put its id in `HEYGEN_AVATAR_ID`; making one costs $2.13). It picks the cheapest that works. The price shown comes from that list, so check [theirs](https://help.heygen.com/en/articles/10060327-heygen-api-pricing-explained) now and then.

Your photo and the narration of those scenes go to HeyGen. Once the face is made, the bot asks HeyGen to delete both. The finished clip stays in your HeyGen account until you delete it. A finished face is kept on your PC, so making the video again doesn't pay again. If something stops halfway, **Carry on** picks up the same order.

Neither way has been run for real yet. Both were tested with stand-ins that answer the way their documentation and code say.

## YouTube's rules that matter here

- **Template videos don't earn.** YouTube won't pay for AI videos that look mass-produced. Your own take, scripts and voice are what set yours apart, so this makes drafts and leaves the posting to you.
- **AI hosts giving money advice don't earn.** That covers AI presented as a human expert on finance, health, law or politics. Keep crypto videos to news and explaining, and don't let the voice pose as an adviser.
- **The AI label** is for realistic AI scenes, people or events. Drawn graphics, AI help with a script and a copy of your own voice don't need it. A talking face made from a photo looks like a real person saying something, so the dashboard picks **Yes** for you on those videos.

Checked December 27, 2026: [monetization rules](https://support.google.com/youtube/answer/1311392), [AI label](https://support.google.com/youtube/answer/14328491), [upload changes](https://developers.google.com/youtube/v3/revision_history).

## Commands and settings

You never need a command. `node cli.js` lists them all if you like them. A few: `node cli.js make --script my-scripts/x.md`, `node cli.js make --trend`, `node cli.js looks`, `node cli.js songs`, `node cli.js shorts ID`, `node cli.js boring ID`, `node cli.js doctor`.

Add `--fact-check auto`, `on` or `off` to a `make` command to set [the fact check](#the-fact-check) for that one video. The setting itself is `factCheck` in `config/settings.json`, and the page changes it for you.

These are only in `config/settings.json`. Close the bot before you change them:

- `"autoDraftCron": "0 6 * * *"` makes a draft each morning at 6 from your topic list, while the bot is open. It only makes drafts.
- `"pagePictures": "off"` shows every source as a quote.
- `"looksOff": ["comic", "synth"]` keeps looks out of the bot's own pick. `node cli.js looks` has the short names.
- `"trendLook": "mine"` uses your own look for trend videos too.
- Leave `trendWatch` and `trendRatios` off. YouTube's rules for programs don't allow the first, and allow the second only for projects it approved.

## If something goes wrong

- **"The agent isn't running"** on the page: the black window has to stay open while you use it. Double-click the icon on your desktop, then reload the page.
- **The AI writer didn't answer:** the page says why. When Google is busy, wait a few minutes. When your free requests are used up, some come back within a minute and the daily ones overnight.
- **"I found no page to take the facts from":** the message says why this subject needs one. Press **Turn the fact check off and make it** in the red line at the top, and the same video is made without one. Or press **Paste a page** and give it the address of an article. With the fact check off this doesn't stop a video.
- **"I went through 8 subjects on your list":** none of them could be backed with a page. Turn the fact check off with the button in the red line, or press **Change it first** on a subject and paste the address of an article.
- **"The AI writer says this one can't be written honestly without a page":** press **Turn the fact check off and make it**, or paste the address of an article about it.
- **The AI writer won't write about a subject at all:** that's Google's AI saying no, not the bot, and the bot doesn't try to get round it. Press **Use My script** in the red line and write or paste the words yourself.
- **Few or no real clips:** add a free Pixabay key in Setup, or type simpler search words, like "phone" or "bank building". A clip that doesn't fit the words is left out, and the scene stays drawn.
- **It didn't hear my "hey AI":** say it at the start of a sentence, not too fast, and a bit closer to the mic. You can also add it by hand at that line on the list.
- **"Hey AI" can't get a price from before March 2024:** the free places it asks may be busy. Press **Try again** later, or choose a price file of your own.
- **A page shows up as a quote:** the video's page says why. The site may refuse a program, or it isn't a US government site.
- **"A Short can be 3 minutes at most":** pick Wide, or cut the script.
- **"This text doesn't fit on screen":** shorten that heading or bullet.
- **"The upload address is gone":** look in YouTube Studio first. If the video isn't there, run `node cli.js reset ID` and approve it again.
- **"Buffer doesn't take this key any more":** a key ends after the time you picked. Make a new one and paste it in Setup.
- **The places are grayed out under "Send it to other places":** Buffer lost its link with that account. Open Buffer and connect it again, then press **Look again** in Setup.
- **The camera didn't start on the Reaction tab:** close other programs that use it, pick it from the list, and press the button again.
- **A new version doesn't work:** press **Go back to version ...** in Setup, or close the bot and open `Undo last update.bat`.
- **A video didn't finish:** open it under **Videos**. It says what went wrong, and **Make it again** starts it with the same script, look and voice.
- **What's on this PC** in Setup says what is missing and how to fix it. The full log is `data\logs\agent.log`. Keys and sign-in codes are hidden in it.

Still stuck? Write on [the Issues page](https://github.com/punkgenius84/after-dark-video-bot/issues). Everybody can read it, so leave out keys and private things.

## License and credits

MIT, see `LICENSE`. Rebuilt from [darkzOGx/youtube-automation-agent](https://github.com/darkzOGx/youtube-automation-agent). `CHANGES.md` lists what changed, and `PRIVACY.md` says what is sent where.
The voices, fonts, sounds, clip sites and news search are listed with their licenses in `THIRD-PARTY.md`. News pages are found with the [GDELT Project](https://www.gdeltproject.org).
