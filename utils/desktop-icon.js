// The "After Dark Video Bot" icon on the Desktop and in the Start menu, so nobody has to look for the
// folder. It is a normal Windows shortcut to EZSetup.bat, whose black window starts small. The bot makes
// it once, the first time it runs. One that you delete stays gone, until you ask for it in Setup.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { paths, writeJsonFile } from './config.js';
import { run } from './ffmpeg.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('desktop'); const NAME = 'After Dark Video Bot'; const TRIES = 3;
const noteFile = () => path.join(paths.data, 'desktop-icon.json'); const kept = () => { try { return JSON.parse(fs.readFileSync(noteFile(), 'utf8')); } catch { return null; } };

// Windows remembers a picture by its file's name and goes on showing the old one. So the shortcut uses
// a copy with a name of its own for each picture. It's among your own files, so it also stays when you
// go back to an earlier version.
const picture = () => path.join(paths.root, 'dashboard', 'icon.ico'); export const markOf = () => { try { return crypto.createHash('sha256').update(fs.readFileSync(picture())).digest('hex').slice(0, 10); } catch { return ''; } };
function pictureCopy() { const mark = markOf(); const to = path.join(paths.data, `icon-${mark}.ico`); try { if (!fs.existsSync(to)) { fs.mkdirSync(paths.data, { recursive: true }); fs.copyFileSync(picture(), to); } return to; } catch { return picture(); } }

// Windows is asked where the Desktop is, so one in OneDrive is found too. Everything goes in as a
// variable, never as part of the command. A second copy of the bot gets its folder's name behind it.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$desk = [Environment]::GetFolderPath('Desktop')
if (-not $desk -or -not (Test-Path -LiteralPath $desk)) { throw 'no Desktop' }
$shell = New-Object -ComObject WScript.Shell
$made = 0
$menu = [Environment]::GetFolderPath('Programs')
foreach ($place in @($desk, $menu)) {
  if (-not $place -or -not (Test-Path -LiteralPath $place)) { continue }
  $file = Join-Path $place ($env:YTA_NAME + '.lnk')
  if (Test-Path -LiteralPath $file) {
    $was = $shell.CreateShortcut($file).TargetPath
    if ($was -and $was -ne $env:YTA_TARGET -and (Test-Path -LiteralPath $was)) { $file = Join-Path $place ($env:YTA_NAME + ' - ' + $env:YTA_FOLDER + '.lnk') }
  }
  if (-not (Test-Path -LiteralPath $file) -and $env:YTA_ONLY_FIX -and ($place -eq $desk -or -not $env:YTA_NEW_MENU)) { continue }
  $link = $shell.CreateShortcut($file)
  $link.TargetPath = $env:YTA_TARGET
  $link.Arguments = 'icon'
  $link.WorkingDirectory = $env:YTA_HOME
  $link.IconLocation = $env:YTA_ICON + ',0'
  $link.Description = 'Opens ' + $env:YTA_NAME
  $link.WindowStyle = 7
  $link.Save()
  if ($shell.CreateShortcut($file).TargetPath -ne $env:YTA_TARGET) { Remove-Item -LiteralPath $file; if ($place -eq $desk) { throw 'wrong target' } else { continue } }
  $made++
}
if (-not $made) { Write-Output 'none'; exit 0 }
Write-Output 'made'
`;

export async function putIcon({ platform = process.platform, root = paths.root, onlyFix = false, newMenu = false, start = run } = {}) {
  if (platform !== 'win32') throw new UserError('The desktop icon is for Windows. On this computer, open the bot with: npm start');
  const target = path.join(root, 'EZSetup.bat'); if (!fs.existsSync(target)) throw new UserError('EZSetup.bat isn\'t in the bot\'s folder any more, so an icon would open nothing. Download the bot again.');
  try { await start('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], { timeoutMs: 30000, env: { ...process.env, YTA_NAME: NAME, YTA_TARGET: target, YTA_HOME: root, YTA_FOLDER: path.basename(root), YTA_ICON: pictureCopy(), YTA_ONLY_FIX: onlyFix ? '1' : '', YTA_NEW_MENU: newMenu ? '1' : '' } }); } catch (error) {
    log.warn(`The desktop icon wasn't made: ${error.message}`); throw new UserError('Windows didn\'t let me make the icon. You can do it by hand: right-click EZSetup.bat in the bot\'s folder, pick Show more options, Send to, then Desktop.', 'no_icon');
  }
  writeJsonFile(noteFile(), { made: true, menu: true, root, icon: markOf() }); return { ok: true };
}

// When the bot starts. Once made, it is never made again by itself. A folder that was moved gets
// the icon that is still there pointed at its new place. One from before 2.7 is made anew once: its
// window starts small now, and it gets its place in the Start menu. When the bot comes with a new
// picture, the icons that are still there get it.
export async function iconAtStart(options = {}) {
  const { platform = process.platform, root = paths.root } = options; const was = kept(); if (platform !== 'win32' || (was?.made && was.menu && was.root === root && was.icon === markOf()) || (!was?.made && was?.tries >= TRIES)) return false;
  try { await putIcon({ ...options, onlyFix: Boolean(was?.made), newMenu: !was?.menu }); if (!was?.made) log.ok(`There is an icon on your Desktop now: ${NAME}`); return true; } catch { writeJsonFile(noteFile(), { ...(was ?? {}), tries: (was?.tries ?? 0) + 1, ...((was?.tries ?? 0) + 1 >= TRIES && was?.made ? { menu: true, root, icon: markOf() } : {}) }); return false; }
}
