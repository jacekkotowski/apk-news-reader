# Runs every query of the given results.json files (Power Query M) in Microsoft's own engine for M, the one of the Power Query SDK, writes what each gave into
# the file, and says how many results are new or not what the file had (exit 1 then, and the changed files stand in the log). Windows only.   cards/m.ps1 <results.json> ...
# All queries go into one: cards/m.pq takes them as texts and works out each by itself, so one that stops does not stop the others.
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; $t0 = Get-Date; $utf = New-Object Text.UTF8Encoding $false
function Say($x) { '[{0,4:N0} s] {1}' -f ((Get-Date) - $t0).TotalSeconds, $x }
$v = '2.160.2'; $sha = '861E4E1DBC60F58B7A8CDA5F5364BAA9D218AC367F09AD53D4CEFA4605151656'; $work = Join-Path $env:TEMP 'm'; New-Item -ItemType Directory $work -Force | Out-Null
Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.powerquery.sdktools/$v/microsoft.powerquery.sdktools.$v.nupkg" -OutFile "$work\sdk.zip"
if ((Get-FileHash "$work\sdk.zip" -Algorithm SHA256).Hash -ne $sha) { throw "PQTest is another file: $((Get-FileHash "$work\sdk.zip").Hash)" }
Expand-Archive "$work\sdk.zip" "$work\sdk" -Force; $pq = (Get-ChildItem "$work\sdk" -Recurse -Filter PQTest.exe | Select-Object -First 1).FullName; Say "PQTest $v"
$files = foreach ($path in $args) {
  $q = foreach ($l in [IO.File]::ReadAllLines((Resolve-Path $path).Path, $utf)) { if ($l -match '^\[("(?:[^"\\]|\\.)*")(?:, (.*))?\],?$') { @{ text = $matches[1]; was = $matches[2] } } }
  @{ path = $path; queries = @($q) }
}
$list = foreach ($f in $files) { foreach ($q in $f.queries) { '"' + (ConvertFrom-Json "[$($q.text)]")[0].Replace('#(', '#(#)(').Replace('"', '""').Replace("`n", '#(lf)') + '"' } }
[IO.File]::WriteAllText("$work\cards.query.pq", [IO.File]::ReadAllText("$PSScriptRoot\m.pq", $utf).Replace('"QUERIES"', ($list -join ",`n")), $utf)
$out = (& $pq run-test -q "$work\cards.query.pq" -p | Out-String); $rows = $null
try { $rows = @((ConvertFrom-Json $out).Output) } catch {}; if ($rows.Count -ne @($list).Count) { $out.Substring(0, [Math]::Min(3000, $out.Length)); throw "$($rows.Count) results for $(@($list).Count) queries" }
$k = 0; $changed = 0
foreach ($f in $files) {
  $here = 0
  $lines = foreach ($q in $f.queries) { $r = $rows[$k++].r; if ($r -cne $q.was) { $here++; if ($q.was) { 'DIFFERENT ' + $q.text.Substring(0, [Math]::Min(300, $q.text.Length)) | Out-Host; "  was $($q.was)" | Out-Host; "  is  $r" | Out-Host } }; "[$($q.text), $r]" }
  $full = (Resolve-Path $f.path).Path; [IO.File]::WriteAllText($full, "[`n" + (@($lines) -join ",`n") + "`n]`n", $utf); Say "$($f.path): $(@($lines).Count) queries, $here new or different"; $changed += $here
  if ($here) { "FILE $($f.path)"; $b = [Convert]::ToBase64String([IO.File]::ReadAllBytes($full)); for ($i = 0; $i -lt $b.Length; $i += 4000) { 'DATA ' + $b.Substring($i, [Math]::Min(4000, $b.Length - $i)) }; 'END' }
}
Say "$changed results new or different"; exit [int]($changed -gt 0)
