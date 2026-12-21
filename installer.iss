; Inno Setup script (Windows installer). Build:  ISCC installer.iss   (needs dist\MultiCheview\ from build_app.py)
#define AppName "MultiCheview"
#ifndef AppVersion
  #define AppVersion "0.4.0"
#endif   ; build_windows.ps1 passes the real one from version.py: ISCC /DAppVersion=x.y.z installer.iss
[Setup]
AppId={{6D7C5D0E-5C1B-4B0A-9E55-4E7C6A4D11C2}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=MultiCheview
; the folder and the Start menu group must not keep one of the app's earlier names: see InstallDir at the end
DefaultDirName={code:InstallDir}
UsePreviousAppDir=no
UsePreviousGroup=no
DefaultGroupName=MultiCheview
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=MultiCheview-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
UninstallDisplayIcon={app}\MultiCheview.exe
; Windows' Restart Manager must find nothing to close: it gives up, and cancels a silent update, when the old app is just
; quitting or when a Windows service has its files open (XtaCache on ARM). PrepareToInstall below closes the app instead.
CloseApplicationsFilter=*.restart-manager-off
[Files]
Source: "dist\MultiCheview\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{group}\MultiCheview"; Filename: "{app}\MultiCheview.exe"
Name: "{autodesktop}\MultiCheview"; Filename: "{app}\MultiCheview.exe"; Tasks: desktopicon
[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked
[Run]
Filename: "{app}\MultiCheview.exe"; Description: "Start MultiCheview"; Flags: nowait postinstall skipifsilent
; an in-app update runs this installer with /RELAUNCH=1 and expects the app to come back
Filename: "{app}\MultiCheview.exe"; Flags: nowait; Check: Relaunch
[Code]
{ The app was called Multichess up to 0.2.0, then MultiP-awn for its first builds after that and MultiPawn in 0.3. Same AppId, so this installer
  updates those installs: it puts the app in a folder with the new name and removes the old program files and shortcuts.
  The user's data moves when the app starts (legacy.py). }
const
  UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{6D7C5D0E-5C1B-4B0A-9E55-4E7C6A4D11C2}_is1';
var
  PrevDir: String;

function OldName(I: Integer): String;
begin
  case I of
    0: Result := 'Multichess';
    1: Result := 'MultiP-awn';
  else Result := 'MultiPawn';
  end;
end;

function Relaunch: Boolean;
begin
  Result := ExpandConstant('{param:RELAUNCH|0}') = '1';
end;

function InitializeSetup: Boolean;
begin
  if not RegQueryStringValue(HKA, UninstallKey, 'InstallLocation', PrevDir) then
    PrevDir := '';
  PrevDir := RemoveBackslashUnlessRoot(PrevDir);
  Result := True;
end;

{ the folder of the last install (a custom one stays), with the app's own folder name brought up to date }
function InstallDir(Param: String): String;
var
  I: Integer;
begin
  Result := PrevDir;
  if PrevDir = '' then
    Result := ExpandConstant('{autopf}\{#AppName}');
  for I := 0 to 2 do
    if (PrevDir <> '') and (CompareText(ExtractFileName(PrevDir), OldName(I)) = 0) then
      Result := ExtractFilePath(PrevDir) + '{#AppName}';
end;

{ the program of the last install if it still had that old name, or '' }
function OldExe(I: Integer): String;
begin
  Result := '';
  if (PrevDir <> '') and FileExists(PrevDir + '\' + OldName(I) + '.exe') then
    Result := PrevDir + '\' + OldName(I) + '.exe';
end;

{ how many programs run from the app's folder (the app, its engine), under any of its names; Kill ends them }
function Running(Kill: Boolean): Integer;
var
  Wmi, List, Proc: Variant;
  I: Integer;
  Path: String;
begin
  Result := 0;
  try
    Wmi := CreateOleObject('WbemScripting.SWbemLocator');
    Wmi := Wmi.ConnectServer('.', 'root\CIMV2', '', '');
    List := Wmi.ExecQuery('SELECT * FROM Win32_Process WHERE Name = "{#AppName}.exe" OR Name = "' + OldName(0) + '.exe" OR Name = "' +
      OldName(1) + '.exe" OR Name = "' + OldName(2) + '.exe" OR Name = "stockfish.exe"');
    for I := 0 to List.Count - 1 do
    begin
      Proc := List.ItemIndex(I);
      if not VarIsNull(Proc.ExecutablePath) then
      begin
        Path := Proc.ExecutablePath;
        Path := Lowercase(Path);
        if (Pos(Lowercase(AddBackslash(ExpandConstant('{app}'))), Path) = 1) or
           ((PrevDir <> '') and (Pos(Lowercase(AddBackslash(PrevDir)), Path) = 1)) then
        begin
          Result := Result + 1;
          if Kill then
            Proc.Terminate(1);
        end;
      end;
    end;
  except
    Log('could not list the running programs: ' + GetExceptionMessage);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  I: Integer;
begin
  Result := '';
  if WizardSilent then
  begin
    { an in-app update: the old version is quitting right now, give it up to 20 seconds }
    for I := 1 to 40 do
      if Running(False) > 0 then
        Sleep(500)
      else
        Break;
  end
  else if Running(False) > 0 then
    if MsgBox('{#AppName} is open. Setup will close it and continue.', mbConfirmation, MB_OKCANCEL) <> IDOK then
    begin
      Result := 'Close {#AppName} and run Setup again.';
      Exit;
    end;
  if Running(True) > 0 then
    Sleep(1500);
  Log('programs still running from the app folder: ' + IntToStr(Running(False)));
end;

procedure RemoveOld(I: Integer);
begin
  if CompareText(PrevDir, RemoveBackslashUnlessRoot(ExpandConstant('{app}'))) <> 0 then
  begin
    { only what the old installer put there; the folder goes only if nothing else is in it }
    DelTree(PrevDir + '\_internal', True, True, True);
    DeleteFile(PrevDir + '\unins000.exe');
    DeleteFile(PrevDir + '\unins000.dat');
    DeleteFile(PrevDir + '\unins000.msg');
  end;
  DeleteFile(OldExe(I));
  RemoveDir(PrevDir);
  DelTree(ExpandConstant('{autoprograms}\') + OldName(I), True, True, True);
  DeleteFile(ExpandConstant('{autodesktop}\') + OldName(I) + '.lnk');
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  I: Integer;
begin
  if CurStep = ssPostInstall then
    for I := 0 to 2 do
      if OldExe(I) <> '' then
        RemoveOld(I);
end;
