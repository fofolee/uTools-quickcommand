$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms,UIAutomationClient,UIAutomationTypes,WindowsBase
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class DesktopActions {
 [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
}
'@
if ($env:QC_TARGET) {
 $target = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:QC_TARGET)) | ConvertFrom-Json
 if ($target.selector) {
   $handle=[DesktopActions]::GetForegroundWindow()
   [uint32]$owner=0
   [void][DesktopActions]::GetWindowThreadProcessId($handle,[ref]$owner)
   if ((Get-Process -Id $owner).ProcessName -ne $target.app) {throw 'Wrong foreground application'}
   $window=[System.Windows.Automation.AutomationElement]::FromHandle($handle)
   $condition=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::AutomationIdProperty,$target.selector)
   $matchesFound=$window.FindAll([System.Windows.Automation.TreeScope]::Descendants,$condition)
   if ($matchesFound.Count -ne 1) {throw 'Control identifier not unique or missing'}
   $matchesFound[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
   exit
 }
 $handle = [IntPtr]([long]$target.windowId)
 [uint32]$owner = 0
 [void][DesktopActions]::GetWindowThreadProcessId($handle,[ref]$owner)
 if (!$owner -or (Get-Process -Id $owner).ProcessName -ne $target.app) {
   $handle = (Get-Process | Where-Object { $_.ProcessName -eq $target.app -and $_.MainWindowHandle } | Select-Object -First 1).MainWindowHandle
 }
 if (!$handle -or ![DesktopActions]::SetForegroundWindow($handle)) { throw 'Cannot activate window' }
 Start-Sleep -Milliseconds 250
 exit
}
$keys = @{9='tab';13='enter';27='escape';37='left';38='up';39='right';40='down';1='Click';2='RightClick'}
$shortcuts = @{65='a';67='c';86='v';88='x';90='z';83='s';70='f'}
$previous=@{}
$end=(Get-Date).AddMinutes(5)
while ((Get-Date) -lt $end) {
 $handle=[DesktopActions]::GetForegroundWindow()
 if ($handle -ne $last) {
  $last=$handle
  [uint32]$owner=0
  [void][DesktopActions]::GetWindowThreadProcessId($handle,[ref]$owner)
  $app=(Get-Process -Id $owner -ErrorAction SilentlyContinue).ProcessName
  $skip=!$app -or $app -match 'utools'
  if (!$skip) { @{kind='focus';app=$app;windowId=$handle.ToInt64()} | ConvertTo-Json -Compress }
 }
 $mods=@()
 if ([DesktopActions]::GetAsyncKeyState(17) -lt 0) { $mods+='control' }
 if ([DesktopActions]::GetAsyncKeyState(16) -lt 0) { $mods+='shift' }
 if ([DesktopActions]::GetAsyncKeyState(18) -lt 0) { $mods+='alt' }
 $allowed=$keys
 if ($mods -contains 'control') { $allowed=$keys+$shortcuts }
 $state=@{}
 foreach ($k in $allowed.Keys) {
   $state[$k]=[DesktopActions]::GetAsyncKeyState($k) -lt 0
   if (!$skip -and $state[$k] -and !$previous[$k]) {
    if ($k -le 2) {
      $p=[Windows.Forms.Cursor]::Position
      if ($k -eq 1) {
        try {
          $el=[System.Windows.Automation.AutomationElement]::FromPoint([System.Windows.Point]::new($p.X,$p.Y))
          $selector=$el.Current.AutomationId
          if ($selector -and $el.Current.ProcessId -eq $owner -and !$el.Current.IsPassword -and $el.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)) {
            @{kind='control';app=$app;selector=$selector} | ConvertTo-Json -Compress
            continue
          }
        } catch {}
      }
      @{kind='mouse';button=$allowed[$k];x=$p.X;y=$p.Y} | ConvertTo-Json -Compress
    } else {
      @{kind='key';key=$allowed[$k];mods=$mods} | ConvertTo-Json -Compress
    }
   }
 }
 $previous=$state
 Start-Sleep -Milliseconds 16
}
