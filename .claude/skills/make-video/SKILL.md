---
name: make-video
description: Write a sourced script and turn it into a video draft. Use when the user wants a video, a Short or a script on a topic, or wants an existing script changed.
---
1. Ask for the topic and the owner's own take on it, unless they gave both. The take is what makes the video theirs, and YouTube doesn't pay for template videos.
2. Find two or more primary sources and read the pages. Note each figure with where it was.
3. Write `my-scripts/<short-name>.md` in the format of `my-scripts/sim-swap.md`. Each `source:` line needs the address of a page you read. Use a `note:` line only for a figure on a page that can't be read by a program, like a scanned PDF, and give the page number.
4. Keep to: no figure without a source, no "studies show", no claims of experience, short spoken sentences, bullets of nine words or fewer.
5. Run `node cli.js make --script my-scripts/<short-name>.md` (add `--format short` for a Short, `--voice mine` for the owner's voice).
6. Fix every CHECK line in the script and run it again. A CHECK that stays is for the owner to decide, so tell them.
7. Look at `contact-sheet.jpg` in the video's folder for text that is hard to read.
8. Tell the owner where the video is. Approving, uploading and paying for a HeyGen face are theirs. If it stops to show a price, give them that price and stop.
