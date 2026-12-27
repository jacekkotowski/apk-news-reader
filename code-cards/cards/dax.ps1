# Runs every DAX query of the given results.json files in the engine inside Power BI Desktop, writes what each gave into the file, and says how many
# results are new or not what the file had (exit 1 then, and the changed files stand in the log). Windows only.   cards/dax.ps1 <results.json> ...
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; $t0 = Get-Date
function Say($x) { '[{0,4:N0} s] {1}' -f ((Get-Date) - $t0).TotalSeconds, $x }
choco install powerbi -y --no-progress 2>&1 | Select-Object -Last 1
$bin = 'C:\Program Files\Microsoft Power BI Desktop\bin'; Say "Power BI Desktop $((Get-Item "$bin\PBIDesktop.exe").VersionInfo.ProductVersion)"
[void][Reflection.Assembly]::LoadFrom("$bin\Microsoft.PowerBI.AdomdClient.dll")
$type = [AppDomain]::CurrentDomain.GetAssemblies() | ForEach-Object { try { $_.GetType('Microsoft.AnalysisServices.AdomdClient.AdomdConnection') } catch {} } | Where-Object { $_ } | Select-Object -First 1
$root = "$env:LOCALAPPDATA\Microsoft\Power BI Desktop\AnalysisServicesWorkspaces"; Start-Process "$bin\PBIDesktop.exe"; $port = $null
foreach ($i in 1..120) { Start-Sleep 1; $f = Get-ChildItem $root -Recurse -Filter '*port.txt' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -Last 1; if ($f) { $port = ((Get-Content $f.FullName -Encoding Unicode) -join '').Trim(); if ($port) { break } } }
if (-not $port) { throw 'Power BI Desktop did not start its engine' }
$c = [Activator]::CreateInstance($type, @("Data Source=localhost:$port")); $c.Open(); Say "engine $($c.ServerVersion) on port $port"
function Send($text) { $k = $c.CreateCommand(); $k.CommandText = $text; [void]$k.ExecuteNonQuery() }
function Reason($e) { $x = $e.Exception; while ($x.InnerException) { $x = $x.InnerException }; $x.Message }
function Value($v) { if ($v -is [DBNull] -or $null -eq $v) { $null } elseif ($v -is [DateTime]) { $v.ToString('yyyy-MM-dd') } elseif ($v -is [double] -and ([double]::IsNaN($v) -or [double]::IsInfinity($v))) { [string]$v } else { $v } }
function Ask($text) {
  $k = $c.CreateCommand(); $k.CommandText = $text; $r = $null
  try {
    $r = $k.ExecuteReader(); $n = $r.FieldCount; $rows = New-Object Collections.ArrayList
    while ($r.Read()) { $row = New-Object object[] $n; for ($i = 0; $i -lt $n; $i++) { $row[$i] = Value $r.GetValue($i) }; [void]$rows.Add($row) }
    @{ cols = [object[]]@(0..($n - 1) | ForEach-Object { $r.GetName($_) }); rows = $rows.ToArray() }
  } catch { @{ stop = (Reason $_) } } finally { if ($r) { $r.Close() } }
}
function Line($q) { $o = [ordered]@{ model = $q.model; dax = $q.dax }; if ($null -ne $q.stop) { $o.stop = $q.stop } elseif ($null -ne $q.cols) { $o.cols = $q.cols; $o.rows = $q.rows }; ConvertTo-Json $o -Depth 6 -Compress }
$changed = 0
foreach ($path in $args) {
  $full = (Resolve-Path $path).Path; $box = [IO.File]::ReadAllText($full) | ConvertFrom-Json; $out = @{}; $here = 0
  foreach ($m in $box.models.PSObject.Properties) {
    Send ('{"createOrReplace":{"object":{"database":"Cards"},"database":{"name":"Cards","compatibilityLevel":1600,"model":' + $m.Value + '}}}')
    Send '{"refresh":{"type":"full","objects":[{"database":"Cards"}]}}'; $c.ChangeDatabase('Cards')
    for ($i = 0; $i -lt $box.queries.Count; $i++) {
      $q = $box.queries[$i]; if ($q.model -ne $m.Name) { continue }
      $a = Ask $q.dax; $new = Line @{ model = $q.model; dax = $q.dax; stop = $a.stop; cols = $a.cols; rows = $a.rows }; $out[$i] = $new
      if ($new -cne (Line $q)) { $here++; if ($null -ne $q.stop -or $null -ne $q.cols) { 'DIFFERENT'; "  was $(Line $q)"; "  is  $new" } }
    }
  }
  $models = @($box.models.PSObject.Properties | ForEach-Object { (ConvertTo-Json $_.Name) + ':' + (ConvertTo-Json $_.Value) }) -join ",`n"
  [IO.File]::WriteAllText($full, "{`"models`":{`n$models`n},`"queries`":[`n" + (@(0..($box.queries.Count - 1) | ForEach-Object { $out[$_] }) -join ",`n") + "`n]}`n")
  Say "$path`: $($box.queries.Count) queries, $here new or different"; $changed += $here
  if ($here) { "FILE $path"; $b = [Convert]::ToBase64String([IO.File]::ReadAllBytes($full)); for ($i = 0; $i -lt $b.Length; $i += 4000) { 'DATA ' + $b.Substring($i, [Math]::Min(4000, $b.Length - $i)) }; 'END' }
}
$c.Close(); Get-Process PBIDesktop, msmdsrv -ErrorAction SilentlyContinue | Stop-Process -Force
Say "$changed results new or different"; exit [int]($changed -gt 0)
