; Inno Setup script (Windows installer). Build:  ISCC installer.iss   (needs dist\MultiPawn\ from build_app.py)
#define AppName "MultiPawn"
#ifndef AppVersion
  #define AppVersion "0.2.0"
#endif   ; build_windows.ps1 passes the real one from version.py: ISCC /DAppVersion=x.y.z installer.iss
[Setup]
AppId={{6D7C5D0E-5C1B-4B0A-9E55-4E7C6A4D11C2}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=MultiPawn
; the folder and the Start menu group must not keep one of the app's earlier names: see InstallDir at the end
DefaultDirName={code:InstallDir}
UsePreviousAppDir=no
UsePreviousGroup=no
DefaultGroupName=MultiPawn
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=MultiPawn-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
UninstallDisplayIcon={app}\MultiPawn.exe
[Files]
Source: "dist\MultiPawn\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{group}\MultiPawn"; Filename: "{app}\MultiPawn.exe"
Name: "{autodesktop}\MultiPawn"; Filename: "{app}\MultiPawn.exe"; Tasks: desktopicon
[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked
[Run]
Filename: "{app}\MultiPawn.exe"; Description: "Start MultiPawn"; Flags: nowait postinstall skipifsilent
; an in-app update runs this installer with /RELAUNCH=1 and expects the app to come back
Filename: "{app}\MultiPawn.exe"; Flags: nowait; Check: Relaunch
[Code]
{ The app was called Multichess up to 0.2.0, then MultiP-awn for its first builds after that. Same AppId, so this installer
  updates those installs: it puts the app in a folder with the new name and removes the old program files and shortcuts.
  The user's data moves when the app starts (legacy.py). }
const
  UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{6D7C5D0E-5C1B-4B0A-9E55-4E7C6A4D11C2}_is1';
var
  PrevDir: String;

function OldName(I: Integer): String;
begin
  if I = 0 then Result := 'Multichess' else Result := 'MultiP-awn';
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
  for I := 0 to 1 do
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

procedure RegisterExtraCloseApplicationsResources;
var
  I: Integer;
begin
  for I := 0 to 1 do
    if OldExe(I) <> '' then
      RegisterExtraCloseApplicationsResource(False, OldExe(I));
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
    for I := 0 to 1 do
      if OldExe(I) <> '' then
        RemoveOld(I);
end;
