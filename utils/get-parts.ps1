# Gets Node.js or ffmpeg straight from its maker, for a Windows where winget is missing or doesn't work.
# EZSetup.bat runs it, after you said yes there. It ends with 0 when the program is in, with 1 when it isn't.
#   Node.js: the LTS installer from nodejs.org. Windows asks for your OK, and its signature is checked first.
#   ffmpeg:  the "essentials" zip from gyan.dev, checked against the maker's checksum. Only ffmpeg.exe and
#            ffprobe.exe are kept, in %LOCALAPPDATA%\Programs\ffmpeg\bin, which needs no admin rights.
param([Parameter(Mandatory = $true)][ValidateSet('node', 'ffmpeg')][string]$What)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # the bar makes downloads many times slower
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$folder = Join-Path ([IO.Path]::GetTempPath()) ('after-dark-parts-' + [Guid]::NewGuid().ToString('N'))

function Get-File($address, $name) {
  $file = Join-Path $folder $name
  Invoke-WebRequest -UseBasicParsing -Uri $address -OutFile $file
  return $file
}
function Test-Sum($file, $expected) {
  if ($expected -notmatch '^[0-9a-fA-F]{64}$') { throw 'The maker''s checksum could not be read.' }
  if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ne $expected) { throw 'The download is damaged. Open EZSetup.bat again.' }
}

try {
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'This Windows is 32-bit. The bot needs a 64-bit Windows.' }
  New-Item -ItemType Directory -Path $folder | Out-Null
  if ($What -eq 'node') {
    Write-Host 'Downloading Node.js from nodejs.org.'
    $all = Invoke-RestMethod -UseBasicParsing -Uri 'https://nodejs.org/dist/index.json'
    $version = ($all | Where-Object { $_.lts -and ($_.files -contains 'win-x64-msi') } | Select-Object -First 1).version
    if ($version -notmatch '^v\d+\.\d+\.\d+$') { throw 'nodejs.org did not say which version is the newest.' }
    $name = "node-$version-x64.msi"
    $file = Get-File "https://nodejs.org/dist/$version/$name" $name
    $sums = Get-File "https://nodejs.org/dist/$version/SHASUMS256.txt" 'sums.txt'
    $line = Get-Content -LiteralPath $sums | Where-Object { ($_ -split '\s+')[1] -eq $name } | Select-Object -First 1
    Test-Sum $file (("$line" -split '\s+')[0])
    if ((Get-AuthenticodeSignature -LiteralPath $file).Status -ne 'Valid') { throw 'Windows does not trust the signature on that file, so it was not opened.' }
    Write-Host 'Installing it. Windows asks if that is OK: press Yes.'
    $done = Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', "`"$file`"", '/passive', '/norestart') -Wait -PassThru
    if ($done.ExitCode -eq 1602) { throw 'The install was cancelled.' }
    if ($done.ExitCode -notin 0, 1641, 3010) { throw "The Node.js installer stopped with code $($done.ExitCode)." }
  } else {
    Write-Host 'Downloading ffmpeg from gyan.dev. It is about 110 MB, so give it a few minutes.'
    $address = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
    $file = Get-File $address 'ffmpeg.zip'
    $sums = Get-File "$address.sha256" 'sum.txt'
    Test-Sum $file (("$(Get-Content -LiteralPath $sums -Raw)".Trim() -split '\s+')[0])
    $to = Join-Path $env:LOCALAPPDATA 'Programs\ffmpeg\bin'
    New-Item -ItemType Directory -Force -Path $to | Out-Null
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($file)
    try {
      foreach ($program in 'ffmpeg.exe', 'ffprobe.exe') {
        $part = $zip.Entries | Where-Object { $_.Name -eq $program } | Select-Object -First 1
        if (-not $part) { throw "$program is not in the download." }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($part, (Join-Path $to $program), $true)
      }
    } finally { $zip.Dispose() }
  }
  exit 0
} catch {
  Write-Host "That didn't work: $($_.Exception.Message)"
  exit 1
} finally {
  Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue
}
