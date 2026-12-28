---
name: hey-ai
description: Make a video from the owner's own recording or script with "hey AI" requests in it, or change what those requests put on screen. Use when the user wants something shown at a certain point, talks about "hey AI", or hands over a recording of themselves.
---
"Hey AI, show ..." said in a recording, or typed in a script, is cut out of the video. What it asks for goes on screen at that spot.

1. **A recording or a video of them:** `node cli.js talk "C:\path\recording.m4a"`. It listens on this PC and prints what it heard, with an id. **A script:** type `hey AI, show ...` as a sentence of its own, right after the line it belongs to, then run `node cli.js make --script my-scripts/<name>.md`.
2. Read the list back to the owner. `?` means the bot isn't sure it was a request, `-` means it couldn't get it and says why.
3. The owner looks it over in the dashboard (`npm start`, then open the video). Every law needs their own yes there. Never press that yes for them, and never write it into `asks.json`.
4. When nothing waits on them: `node cli.js asked ID`. Then look at `contact-sheet.jpg` in the video's folder.
5. Approving and uploading are theirs.

What works: a law ("the law on wire fraud", "18 USC 1343"), a price chart for a date ("a chart for BTC on December 15th 2023"), a clip, a picture, one big number, a US government page, words on screen, or a file they added themselves. "Full screen", "on the left" and "for five seconds" change how it shows.

Don't promise more: it doesn't take clips from YouTube, doesn't show people beside a crime story, and leaves a request out when it can't find the real thing. A number the owner asks for still goes through the fact check.

A recording and a video of them are private. Don't open anything in a video's `recording` folder or in `data/talk`.
