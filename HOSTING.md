# Putting the bot online and sending out new versions

For the owner and for Claude. None of this is in the zip that people download.

## Where things are
- The source and `docs/` go in one public GitHub repo. GitHub Pages shows `docs/` as the download page: branch `main`, folder `/docs`.
- The zip isn't in the repo. It is attached to a **release**, with `update.json` and `update.json.sig`. The bot reads those three from the newest release, by itself or when somebody presses Update.
- `release-config.json` names the repo, the zip and the public key. After the first release, don't change `folder` or `zip`, and don't remove a key.

## Once, before the first release
1. The name, the line under it, the repo and the contact are picked. They're in `release-config.json`, and `node tools/set-name.mjs` puts them everywhere. Run it again after a merge. In the repo's settings, keep **Issues** turned on, because it's the contact.
2. On the owner's PC, run `node make-key.mjs`. Put the **public** key it shows in `keys` in `release-config.json`. The private key stays on that PC, with a copy on a USB stick.
3. Read `PRIVACY.md`. Does it name every service the bot sends something to, and is every line true?
4. `node tools/make-pictures.mjs`, `node tools/make-site.mjs`, and `node tools/check-release.mjs`. Put private words (your legal first and last name, e-mail names, but not Wayne, since that's in the public name) in `.video-bot-release/private-words.txt` in your home folder first, one per line, so it looks for those too.
5. Make the repo public with one clean commit. Not the history of a private one, because old commits can hold private things. Use GitHub's no-reply address for commits.
6. Turn on Pages: Settings, Pages, Deploy from a branch, `main`, `/docs`. Turn on two-factor sign-in for the account if it isn't on. Settings, General, Releases has **Enable release immutability**. Turn that on too, so a published file can't be swapped.
7. People on 2.4 have no Update button. Send them to the download page once. `CHANGES.md` has the steps for them.

## Every release
1. Raise the version in `package.json` and run `npm install --package-lock-only`. (2.5.0 is already set, for the first release.)
2. Write what's new at the top of `CHANGES.md` under `## 2.6`, as short "- " lines, most useful first. People read these before they update, and each line is cut at 400 letters. Text without a "- " isn't shown in the bot.
3. If a look changed: `node scripts/look-samples.mjs ID`, and `node tools/make-pictures.mjs` for the download page. If the bot talks to a new site, add it to `PRIVACY.md` first and run `node tools/make-site.mjs`.
4. Run `npm test`, then `node tools/make-release.mjs`. It stops when it finds a key, a private file, an e-mail address, a missing license or unfinished text.
5. Send the owner `sign-2.6.0.mjs` from that folder. They run it on the PC with the key and send back the line it prints. Or send them the line in `paste-to-sign.txt`, which does the same when pasted into cmd. Then: `node tools/finish-release.mjs "folder" "the line"`. (`sign-release.mjs` does it in one go when the whole folder is on that PC.)
6. Try it: unzip it into a new folder and open `EZSetup.bat`.
7. On GitHub: Releases, Draft a new release, tag `v2.6.0`, paste `release-notes.md`, drop in the three files, and publish as the latest release. With `update.json.sig` missing, nobody gets the update.

**From 2.8.2 on, publishing puts it on people's PCs.** Each bot looks when it's opened and every hour, checks the signature, the size, the hash and a trial start, and then puts the version in without a press (`AutoUpdate` in `utils/update-routes.js`). So do step 6 before step 7. People can turn it off in Setup. A version that failed on a PC, or that somebody went back from, isn't tried there again by itself.

Commit and push the source too. Pages shows changes in `docs/` a minute or two later.

## If something goes wrong
- **A bad version is out:** put out a higher number with the fix. Bots get it by themselves, and never go to a lower number. Deleting the release only stops new downloads.
- **The key is lost:** make a new one, add its public half to `keys`, and tell people to download that version by hand. Older bots refuse it.
- **Somebody else has the key:** the same, and take the old public key out.

## Rules for changes
- Database changes only add. An older version has to keep working after somebody goes back.
- `utils/update-files.mjs` uses Node alone, and `start`, `parts`, `failed`, `undo` and exit code 75 keep their meaning, because an old `EZSetup.bat` may call a new one.
- Never put a file of the user's on the release list. `badPath` refuses the known ones.

## Limits
GitHub Pages allows about 100 GB of traffic a month and isn't meant for running a business. The zip comes from Releases, not from Pages.
