; Inno Setup script (Windows installer). Build:  ISCC installer.iss   (needs dist\MultiP-awn\ from build_app.py)
#define AppName "MultiP-awn"
#ifndef AppVersion
  #define AppVersion "0.2.0"
#endif   ; build_windows.ps1 passes the real one from version.py: ISCC /DAppVersion=x.y.z installer.iss
[Setup]
AppId={{6D7C5D0E-5C1B-4B0A-9E55-4E7C6A4D11C2}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=MultiP-awn
; the folder and the Start menu group must not keep the app's first name: see InstallDir at the end
DefaultDirName={code:InstallDir}
UsePreviousAppDir=no
UsePreviousGroup=no
DefaultGroupName=MultiP-awn
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=MultiP-awn-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
UninstallDisplayIcon={app}\MultiP-awn.exe
[Files]
Source: "dist\MultiP-awn\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{group}\MultiP-awn"; Filename: "{app}\MultiP-awn.exe"
Name: "{autodesktop}\MultiP-awn"; Filename: "{app}\MultiP-awn.exe"; Tasks: desktopicon
[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked
[Run]
Filename: "{app}\MultiP-awn.exe"; Description: "Start MultiP-awn"; Flags: nowait postinstall skipifsilent
; an in-app update runs this installer with /RELAUNCH=1 and expects the app to come back
Filename: "{app}\MultiP-awn.exe"; Flags: nowait; Check: Relaunch
[Code]
{ Up to 0.2.0 the app was called Multichess. Same AppId, so this installer updates those installs: it puts the app in a folder
  with the new name and removes the old program files and shortcuts. The user's data moves when the app starts (legacy.py). }
const
  OldName = 'Multichess';
  UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{6D7C5D0E-5C1B-4B0A-9E55-4E7C6A4D11C2}_is1';
var
  PrevDir: String;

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
begin
  if PrevDir = '' then
    Result := ExpandConstant('{autopf}\{#AppName}')
  else if CompareText(ExtractFileName(PrevDir), OldName) = 0 then
    Result := ExtractFilePath(PrevDir) + '{#AppName}'
  else
    Result := PrevDir;
end;

function OldExe: String;
begin
  Result := '';
  if PrevDir <> '' then
    Result := PrevDir + '\' + OldName + '.exe';
end;

procedure RegisterExtraCloseApplicationsResources;
begin
  if (OldExe <> '') and FileExists(OldExe) then
    RegisterExtraCloseApplicationsResource(False, OldExe);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if (CurStep <> ssPostInstall) or (OldExe = '') or not FileExists(OldExe) then
    exit;
  if CompareText(PrevDir, RemoveBackslashUnlessRoot(ExpandConstant('{app}'))) <> 0 then
  begin
    { only what the old installer put there; the folder goes only if nothing else is in it }
    DelTree(PrevDir + '\_internal', True, True, True);
    DeleteFile(PrevDir + '\unins000.exe');
    DeleteFile(PrevDir + '\unins000.dat');
    DeleteFile(PrevDir + '\unins000.msg');
  end;
  DeleteFile(OldExe);
  RemoveDir(PrevDir);
  DelTree(ExpandConstant('{autoprograms}\') + OldName, True, True, True);
  DeleteFile(ExpandConstant('{autodesktop}\') + OldName + '.lnk');
end;
