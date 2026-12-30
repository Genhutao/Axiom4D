# Pack only project files. Developer dependencies and scratch captures stay local.
$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
function New-AxiomArchive {
  param([string]$FileName,[string[]]$Items)
  $target = Join-Path $root $FileName
  $stream = [System.IO.File]::Open($target,[System.IO.FileMode]::Create,[System.IO.FileAccess]::Write,[System.IO.FileShare]::None)
  $zip = [System.IO.Compression.ZipArchive]::new($stream,[System.IO.Compression.ZipArchiveMode]::Create,$false)
  $checks = @{}
  try {
    foreach ($relative in $Items) {
      $source = Join-Path $root $relative
      if (-not (Test-Path -LiteralPath $source)) { throw "Missing release input $relative" }
      $files = if (Test-Path -LiteralPath $source -PathType Container) {
        Get-ChildItem -LiteralPath $source -Recurse -File | Sort-Object FullName
      } else {Get-Item -LiteralPath $source}
      foreach ($file in $files) {
        if (-not $file.FullName.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)) {throw 'Unexpected archive path'}
        $name = $file.FullName.Substring($root.Length+1).Replace('\','/')
        if ($checks.ContainsKey($name)) {throw "Duplicate archive entry $name"}
        $checks[$name] = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$name,[System.IO.Compression.CompressionLevel]::Optimal)
      }
    }
  } finally {$zip.Dispose();$stream.Dispose()}
  $verify = [System.IO.Compression.ZipFile]::OpenRead($target)
  try {
    if ($verify.Entries.Count -ne $checks.Count) {throw 'Archive count mismatch'}
    foreach ($entry in $verify.Entries) {
      $inputStream = $entry.Open()
      try {$digest = (Get-FileHash -InputStream $inputStream -Algorithm SHA256).Hash}
      finally {$inputStream.Dispose()}
      if ($digest -ne $checks[$entry.FullName]) {throw "Failed to verify $($entry.FullName)"}
    }
  } finally {$verify.Dispose()}
  Write-Output "$FileName  $($checks.Count) entries verified"
}
New-AxiomArchive -FileName 'Axiom4D-SDK.zip' -Items @('dist','engine','examples','docs','app','bench','scripts','tests','index.html','Axiom4D.html','README.md','START.txt','LICENSE','package.json','package-lock.json','.gitignore','.gitattributes')
New-AxiomArchive -FileName 'Axiom4D-Offline.zip' -Items @('Axiom4D.html','examples/sandbox.html','examples/starter.html','examples/cluster.stage.json','examples/perfect-flight.replay.json','START.txt','LICENSE')
$digests = foreach ($file in @('Axiom4D-Offline.zip','Axiom4D-SDK.zip','Axiom4D.html')) {
  $hash = (Get-FileHash -LiteralPath (Join-Path $root $file) -Algorithm SHA256).Hash.ToLowerInvariant()
  "$hash  $file"
}
[System.IO.File]::WriteAllText((Join-Path $root 'SHA256SUMS.txt'),($digests -join "`n")+"`n",[System.Text.UTF8Encoding]::new($false))
Get-Item -LiteralPath (Join-Path $root 'Axiom4D-SDK.zip'), (Join-Path $root 'Axiom4D-Offline.zip') | Select-Object FullName,Length
