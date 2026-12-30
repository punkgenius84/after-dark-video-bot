# Privacy policy for After Dark Video Bot

Last changed: December 30, 2026

After Dark Video Bot is a free program that runs on your own PC. There is no account with us, no server of ours, no ads and no tracking. The people who make it never get your videos, voice, keys, sign-in or numbers. GitHub shows us how many times a file was downloaded, and nothing about who did it.

It uses **YouTube API Services** to upload your videos, read your numbers and fill the Trends page. By using that part you also agree to the [YouTube Terms of Service](https://www.youtube.com/t/terms), and the [Google Privacy Policy](https://policies.google.com/privacy) covers what Google does with it. YouTube and Google didn't make this program and don't stand behind it.

## What stays on your PC

All of this is in the bot's own folder, or in the folder you chose for it:

- your scripts, videos, thumbnails, pictures, clips and songs
- your voice recording and the copy made from it, and your photo or video if you add one for a talking face
- text you typed and didn't use yet, when you press **Save and quit**. The browser window keeps it until you open that page again
- recordings and videos of you talking or reacting, the video you react to, what the bot heard in them, and where in the picture your face is
- your keys, the one from Buffer too, and your Discord webhook, in the file `.env`, and your YouTube sign-in, in the `config` folder. They aren't encrypted, so anyone who can open that folder can use them
- your settings, a log of what the bot did, a list of your videos, and where you sent each Short, with the words of that post
- what each video was made from: the text of its source pages, pictures of pages it shows, and a list of the clips and music in it

It stays until you delete it. Some things go by themselves while you use the bot: a recording you added under **My recording** goes after a day, but the copy in its video's folder stays. Free clips it downloaded go after 45 days, or sooner when they take more than 3 GB. Search answers from the clip sites go after about a day, and the small pictures of those clips after 7 days. The log starts over when it gets big.

The bot sets no cookies. To take a picture of a source page it opens that page in the Edge or Chrome on your PC, in an empty profile without your sign-ins. That profile is deleted right after, with any cookies the page set.

## What it reads from YouTube, and why

You sign in with a Google project that you make yourself, so the permission is between you, your own project and Google. If you add more than one channel, you do this for each of them. You give two permissions:

- **Manage your YouTube account:** to upload the videos you approve, add their thumbnail and captions, add a Spanish caption track, title and description if you approve them, see if they are public, and read their views, likes and comment counts. It reads your channel's name, handle and small picture, and keeps them on this PC, so you can see which channel a video goes to. For Trends it also reads your channel's keywords, to suggest topics, and searches public videos. The permission itself allows more than that. The bot doesn't use the rest.
- **See your YouTube Analytics reports:** to show you, on the Channel page, how long people watched, where they stopped, where they came from, and how many subscribed.

If you use Trends, it reads the titles, channel names, dates, lengths, languages, views and subscriber counts of public videos on your topics, and shows their small pictures. **Top videos** does the same for a fixed list of wide subjects, like news and science, and for YouTube's own charts. **Hot on Google** also shows the words people typed on YouTube to find your videos.

When you open a card to change it, or make a video from it, it also reads that one video's description with its chapters, and its tags. They are used once, to work out how the video is built: how it opens, the order of its parts, its pace and its ending. Only that card is kept. It doesn't read comments, and it never downloads a video, its sound or its captions.

**A transcript you copy yourself.** If you press **Get closer with its transcript**, the bot looks at what you copied once you come back to its page, and your browser may ask you first. It looks only after that press. When it isn't a transcript, nothing is kept. A transcript is deleted when the script is written, when you take it out again, or after a day.

**How long it keeps that.** Your own numbers are refreshed once a day while you're signed in, and numbers older than 30 days are deleted. Your channel's name and picture are read again once a week. What Trends read is deleted after 7 days. The bot does this when it's open. Topics that came from your channel's keywords stay in your settings until you take them off the list or disconnect YouTube.

**With several channels,** each has its own sign-in and its own numbers. They are never added together or compared with each other, and a video goes only to the channel you approved it for.

**Who else gets it.** Your own numbers go to nobody, and to no AI writer. If you use an AI writer, titles from Trends go to it, so it can name the subjects, and the description, chapters, tags or transcript of the one video you're making yours like. The words people typed to find you are only shown to you. If you press one, it becomes your subject, like one you typed. None of it is sold or used for ads.

## What leaves your PC, and to whom

Everybody on this list sees your internet address, like any website you open. Most also see the name of the program that asks. Beyond that, only the parts you use send anything:

- **YouTube (Google):** the videos, thumbnails, captions and text you approve, the Spanish ones too, your topics when you look at Trends, and the questions for your numbers. The small picture of your channel comes from Google's picture server (ggpht.com or googleusercontent.com) once a week. The small pictures on the Trends page load from YouTube in your own browser.
- **Google Gemini**, if you add a key: your topic, your own take, your channel's name, the lines you gave the writer, what you wrote about your channel, your views and how you talk, text from the pages the bot finds for it, titles from Trends, and the description, chapters, tags and the transcript you copied of the one video you're making yours like. The script goes too when the AI wrote it. Your own script goes only when you turn on openings for it, let the AI pick clips for it, or ask for Short ideas or a second opinion. If you choose Gemini for Spanish subtitles, it gets every spoken line, the title and the description of each finished video, also of your own scripts. When you say or type "hey AI" and the bot has to look for a law or an agency's page, the subject you asked for goes, and for a law also the line you said before it. A recording or a video of you never goes. With real clips turned on, it also gets small pictures of the clips and the search words. On the free plan Google may use what it gets to improve its products. A setting that is off as it comes, `trendWatch`, would let Gemini watch a public YouTube video by its address.
- **Cloudflare**, if you add its free key: one line that describes a thing to draw for a thumbnail, when no ready-made picture fits your video or when you press **Make a new picture with AI**. With an AI writer, Gemini thinks of that thing from the video's title and the words on the thumbnail, also for your own scripts. Without one, plain words from the title go to Cloudflare, and names are left out. The script and your own pictures never go. Cloudflare lists the model it asks first as "zero data retention".
- **OpenAI**, only if you add its paid key and choose it as the writer: the same text that Gemini would get, without the clips.
- **News search for Trends:** the [GDELT Project](https://www.gdeltproject.org) and Hacker News search (run by Algolia) get a few words about the subject. Then the bot opens the news pages it found.
- **Wikipedia:** your topic, or a few words of it.
- **Google Trends:** your country, to get the public list of top searches, with the news titles Google gives beside each.
- **Source pages:** the bot opens the pages you name, or the ones it found, to read them. For a scene that shows a real page, Edge or Chrome opens it, and that page can load parts from other sites, as it would for you.
- **Clip sites:** Pixabay, Pexels, NASA, the Internet Archive and Wikimedia Commons get the search words, for clips and for pictures. Pixabay and Pexels also get your key for them. The script isn't sent.
- **Price charts:** jsDelivr, or Cloudflare Pages when that doesn't answer, get the coin and the dates. For Bitcoin and Ethereum prices from before March 2024, one of four public Ethereum services (PublicNode, dRPC, 1RPC or LlamaNodes) is asked for the trades of those days.
- **Laws:** the site of the US Code (uscode.house.gov), GovInfo when that doesn't answer, and the Florida Senate (flsenate.gov) get the number of the law you asked for.
- **GitHub:** for updates, for the voices when you press their button, and once for the parts that listen to your recording. The bot asks for the newest version when it starts and every hour while it's open, and downloads a new one by itself. It sends nothing about you. Setup, "Updates and the desktop icon", has a switch for looking and one for putting new versions in.
- **The Spanish translator**, if you press Get it: the files come from Mozilla's storage at Google and from npm. After that it works on your PC and sends nothing.
- **npm, and Microsoft's winget**, which gets Node.js and ffmpeg from their makers: when `EZSetup.bat` or an update installs parts.
- **Discord**, if you add a webhook: the title and link of a video once it is public, and a test message when you press that button.
- **Buffer** (api.buffer.com and uploads.buffer.com), only if you add its key and turn it on: when you press Send, the Short, the words you wrote, the account you ticked and your answer about AI. Buffer passes them on to the places you ticked, like X or TikTok. When you open Setup or the page of a Short, the bot asks Buffer which accounts you connected there. Nothing it read from YouTube goes to Buffer.
- **X**, only if you press Open X with these words: your browser opens X with those words in the address.
- **HeyGen**, only if you add its paid key and choose it: your photo or the id of your avatar, and the voice for those scenes. The bot asks HeyGen to delete both afterwards. The finished clip stays in your HeyGen account.
- **ElevenLabs**, only if you add its paid key and choose it: the lines it speaks.

Each of them has its own privacy policy. With Ollama as the AI writer, writing stays on your PC. The free voices, your copied voice, the Spanish translator on this PC, the music, the captions and the drawing all work on your PC and send nothing.

## How to take it back

- **Disconnect YouTube:** press **Disconnect YouTube from this PC** in Setup. It ends the permission at Google and deletes every sign-in, your saved numbers, the Trends list and the topics it took from your channel right away. The videos stay, here and on your channel.
- **One of several channels:** press **Take it off** beside it. That ends its permission at Google and deletes its sign-in, name, picture and saved numbers. The others stay, unless Google ends them with it, and then the bot tells you.
- You can also end the permission on [Google's security page](https://security.google.com/settings/security/permissions). Then press Disconnect in the bot too, so what it saved is deleted right away. If you don't, the bot notices and deletes it within 30 days, as long as you still open it.
- **Your voice:** press **Delete my voice from this PC** in Setup. **Your face:** run `node cli.js my-face forget`.
- **Spanish subtitles:** turn them off on the page of a video. `node cli.js spanish forget` deletes the translator.
- **Pictures, clips and songs you added:** press Delete beside them on the Make page.
- **Discord:** press **Remove it from this PC** in Setup, and delete the webhook in Discord.
- **Buffer:** press **Remove it from this PC** in Setup, and delete the key in Buffer. What was posted stays until you delete it on that site.
- **Keys:** take the line out of `.env`, and delete the key on the site that gave it to you.
- **A finished video, with any recording of you in it:** delete its folder in `data\videos`.
- **Everything:** disconnect YouTube, then delete the bot's folder. If you moved the big files with `DATA_DIR` or `MODELS_DIR`, delete those folders too.

## Questions or complaints

Write to us on [the bot's Issues page on GitHub](https://github.com/punkgenius84/after-dark-video-bot/issues). You need a free GitHub account to post there. Everybody can read it, so don't put keys or private things in it.

If this policy changes in a way that matters, the new version of the bot says so and asks you again before you sign in to YouTube.
