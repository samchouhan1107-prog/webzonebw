; WEBZONEBW PC Cleaner — Inno Setup Installer Script
; Compile with Inno Setup Compiler (ISCC) to produce setup.exe
; Requires: the built standalone exe from build.py (dist\WEBZONEBW PC Cleaner.exe)

#define MyAppName "WEBZONEBW PC Cleaner"
#define MyAppVersion "1.0.7"
#define MyAppPublisher "WEBZONEBW"
#define MyAppExeName "WEBZONEBW PC Cleaner.exe"
#define MyAppURL "https://webzonebw.in"

[Setup]
AppId={{7C3A1F20-4E2D-4B9A-8C1D-6F3E2A1B4C8D}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={localappdata}\Programs\{#MyAppName}
OutputDir=..\dist\candidate-1.0.7
OutputBaseFilename=WEBZONEBW PC Cleaner Setup 1.0.7
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
LicenseFile=
InfoBeforeFile=
Uninstallable=yes
ChangesEnvironment=yes
Compression=lzma
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
; Install per-user (no admin required) so no elevation prompt

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked
Name: "quicklaunchicon"; Description: "{cm:CreateQuickLaunchIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; The standalone bundled executable (no Python required on target machine)
Source: "..\dist\candidate-1.0.7\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
; Optional icon (if provided)
; Source: "resources\icon.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{desktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon
Name: "{userappdata}\Microsoft\Internet Explorer\Quick Launch\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: quicklaunchicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesanddirs; Name: "{app}"

[Code]
function InitializeSetup(): Boolean;
begin
  Result := True;
end;
