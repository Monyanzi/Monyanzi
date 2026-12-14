param(
  [string]$ArchivePath = "",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$ArchiveDir = Join-Path $RepoRoot "archive"

if (-not $ArchivePath) {
  $Latest = Get-ChildItem -Path $ArchiveDir -Filter "site-backup-*.zip" -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $Latest) {
    throw "No site-backup-*.zip archive found in $ArchiveDir. Pass -ArchivePath explicitly."
  }
  $ArchivePath = $Latest.FullName
}

if (-not (Test-Path $ArchivePath)) {
  throw "Archive not found: $ArchivePath"
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$Zip = [System.IO.Compression.ZipFile]::OpenRead($ArchivePath)

try {
  $ManifestEntry = $Zip.GetEntry("MANIFEST.json")
  if (-not $ManifestEntry) {
    throw "Archive is missing MANIFEST.json and cannot be safely verified."
  }

  $Reader = New-Object System.IO.StreamReader($ManifestEntry.Open())
  try {
    $Manifest = $Reader.ReadToEnd() | ConvertFrom-Json
  } finally {
    $Reader.Dispose()
  }

  Write-Host "Archive: $ArchivePath"
  Write-Host "Created: $($Manifest.createdAt) | Commit: $($Manifest.gitCommit) | Files: $($Manifest.fileCount)"

  if ($DryRun) {
    Write-Host "[DryRun] Verified $($Manifest.files.Count) archived files ready to restore:"
    $Manifest.files | Select-Object -First 15 | ForEach-Object { Write-Host "  - $($_.path)" }
    if ($Manifest.files.Count -gt 15) {
      Write-Host "  ... and $($Manifest.files.Count - 15) more files."
    }
    exit 0
  }

  $Sha = [System.Security.Cryptography.SHA256]::Create()
  $Restored = 0

  foreach ($Item in $Manifest.files) {
    $Entry = $Zip.GetEntry($Item.path)
    if (-not $Entry) {
      throw "Missing entry in zip: $($Item.path)"
    }

    $DestPath = Join-Path $RepoRoot ($Item.path -replace "/", "\")
    $DestDir = Split-Path -Parent $DestPath
    if (-not (Test-Path $DestDir)) {
      New-Item -ItemType Directory -Path $DestDir -Force | Out-Null
    }

    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($Entry, $DestPath, $true)

    $Bytes = [System.IO.File]::ReadAllBytes($DestPath)
    $Hash = ([System.BitConverter]::ToString($Sha.ComputeHash($Bytes)) -replace "-", "").ToLowerInvariant()
    if ($Hash -ne $Item.sha256) {
      throw "Checksum mismatch after restoring $($Item.path)"
    }
    $Restored += 1
  }

  Write-Host "Successfully restored and verified $Restored files."
  Write-Host "Next steps: remove any decommissioned-only files (e.g. src/components/NeonSignStage.tsx, src/assets/decommission/), then run 'npm install && npm run build'."
} finally {
  $Zip.Dispose()
}
