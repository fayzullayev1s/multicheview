; Inno Setup script (Windows installer). Build:  ISCC installer.iss   (needs dist\Multichess\ from build_app.py)
#define AppName "Multichess"
#ifndef AppVersion
  #define AppVersion "0.1.2"
#endif   ; build_windows.ps1 passes the real one from version.py: ISCC /DAppVersion=x.y.z installer.iss
[Setup]
AppId={{6D7C5D0E-5C1B-4B0A-9E55-4E7C6A4D11C2}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Multichess
DefaultDirName={autopf}\Multichess
DefaultGroupName=Multichess
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=Multichess-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
UninstallDisplayIcon={app}\Multichess.exe
[Files]
Source: "dist\Multichess\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{group}\Multichess"; Filename: "{app}\Multichess.exe"
Name: "{autodesktop}\Multichess"; Filename: "{app}\Multichess.exe"; Tasks: desktopicon
[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked
[Run]
Filename: "{app}\Multichess.exe"; Description: "Start Multichess"; Flags: nowait postinstall skipifsilent
; an in-app update runs this installer with /RELAUNCH=1 and expects the app to come back
Filename: "{app}\Multichess.exe"; Flags: nowait; Check: Relaunch
[Code]
function Relaunch: Boolean;
begin
  Result := ExpandConstant('{param:RELAUNCH|0}') = '1';
end;
