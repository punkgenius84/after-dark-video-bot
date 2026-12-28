# After Dark Video Bot

**Wayne's World After Dark's free AI video maker**

Turns your script, or just a topic, into a narrated video on your own Windows PC, and uploads it to YouTube once you approve it. Free for everybody, with no paid key.

**[Download for Windows](https://github.com/punkgenius84/after-dark-video-bot/releases/latest/download/after-dark-video-bot.zip)** or see [the download page](https://punkgenius84.github.io/after-dark-video-bot/) first.

![Frames of videos the bot made](https://punkgenius84.github.io/after-dark-video-bot/img/preview.jpg)

## Get it

1. Right-click the zip, pick **Properties**, tick **Unblock** if it's there, and press OK.
2. Right-click it again, pick **Extract All**, and choose a folder you'll keep.
3. Open `EZSetup.bat` in the new folder. If Node.js or ffmpeg is missing, it offers to install them. Both are free. Your browser opens by itself.

`EZSetup.bat` is also how you start the bot every other time. Keep the black window open while you use it. Don't use the green **Code** button or "Source code". Those are for programmers.

## Your first video

1. In **Setup**, type your channel's name and press **Get the free voices**.
2. Press **Make** and pick **Quick test**.
3. Pick a look and a voice, or leave them as they are.
4. Press **Make this video**.
5. Watch it on the page. If you hear the voice, everything works.

Next, try your own script, or add the free Gemini key in Setup and press **Trends**.

## What it does

- **Finds ideas.** Trends shows what people are watching on your topics. One press finds pages about it, writes an original script and makes a draft.
- **Plans your week.** Up to seven videos, each with its own subject, look and way of telling it. You see the plan first, and it makes one draft after another.
- **Speaks** with 13 free voices that run on your PC, or a copy of your own voice.
- **Draws** wide videos and Shorts in 32 moving looks, with music, sound effects and captions that light up word by word.
- **Shows real things:** free video clips, the real page behind a fact, moving charts, and your own pictures and videos.
- **Sounds like a person.** It reads each script it wrote once more as if out loud, and says stiff lines the way you would.
- **Speaks to Spanish viewers too,** if you want: subtitles, title and description in Spanish, free, that you read and approve first.
- **Checks** every figure in the script against your sources and shows you what it can't find. You choose how strict it is.
- **Listens to you.** Record yourself and say "hey AI, show the law on wire fraud" or "hey AI, give me a Bitcoin chart for December 15th 2023". It cuts those words out and puts that on the screen right there, never over your face.
- **Uploads only what you watched and approved.** Then it can post it to your Discord, cut Shorts from it, and show you where viewers left.
- **Updates with one button,** and goes back if a new version doesn't work.

[The full guide](GUIDE.md) explains all of it.

## What it costs

| | |
|---|---|
| Works right away, with no key | your own scripts, voices, looks, music, captions, charts, Shorts, some free clips |
| Needs a free key | writing from a topic or a trend (Google Gemini), many more clips (Pixabay) |
| Needs a free Google sign-in | uploading, Trends, and your channel's numbers |
| Paid, off unless you choose it | a HeyGen talking face, ElevenLabs voices, OpenAI as the writer |

## What your PC needs

Windows 11, 8 GB of memory and about 2 GB free, or 3 GB with your own voice. No graphics card. Free clips it downloads can take up to 3 GB more, and old ones go by themselves.

## Private by design

It runs on your PC. There is no server and no tracking. Your keys, voice and videos never go to the people who make this. The [privacy policy](PRIVACY.md) says what is sent where, and how to take it back.

It uses YouTube API Services, and [YouTube's Terms of Service](https://www.youtube.com/t/terms) apply to that part. YouTube is a trademark of Google LLC, which didn't make this and doesn't stand behind it.

## Something wrong?

Look at the end of [the guide](GUIDE.md#if-something-goes-wrong) first. Still stuck? Open an issue on [the Issues page](https://github.com/punkgenius84/after-dark-video-bot/issues). Everybody can read it. Say what you pressed and what the page said. Never post your `.env` file, a key, or anything from the `config` folder.

## License

MIT, see [LICENSE](LICENSE). Built from [darkzOGx/youtube-automation-agent](https://github.com/darkzOGx/youtube-automation-agent), rebuilt nearly from scratch. [CHANGES.md](CHANGES.md) lists what changed. The voices, fonts, sounds and other parts by other people are in [THIRD-PARTY.md](THIRD-PARTY.md).
