---
name: find-law
description: Find the real law for a "hey AI" request or a script line, from the official page. Use when the user asks which law or statute covers something they say in a video.
---
1. Give the `law-checker` subagent the line of the script and the place (federal, or which state). It returns at most three laws with the exact words.
2. Show them to the owner with the address of the official page, and say what each one covers and what it doesn't. Say that this isn't legal advice only if they ask what they should do about it.
3. When they pick one, put it in as `hey AI, show 18 USC 1343` or `hey AI, show Florida statute 817.034`. The bot opens the official page itself, takes the words from there, and asks for their yes in the dashboard.

The bot reads federal laws and Florida statutes. For another state, use a `[quote]` scene with the words from the state's own site and a `source:` line. Texas, California and New York are next in line, and need a reader in `utils/ask/law.js` with a test for each.

Never write a law from memory. If the official page doesn't open, say so and stop.
