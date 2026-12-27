; ====================================================================
; WEBZONEBW PC Cleaner Agent — Inno Setup Installer Script
; ====================================================================
; Build:   iscc WebZoneBWCleanerAgent.iss
; Output:  Output\WebZoneBW-Cleaner-Agent-Setup.exe
;
; Security notes:
;   - No secrets are embedded in this installer.
;   - No inbound ports are opened.
;   - Agent runs as the current user (no service, no silent persistence).
;   - First launch requires user pairing via the WEBZONEBW dashboard.
; ====================================================================

#define MyAppName "WEBZONEBW PC Cleaner Agent"
#define MyAppVersion "2.0.0"
#define MyAppPublisher "WEBZONEBW"
#define MyAppURL "https://webzonebw.in"
#define MyAppExeName "pc-cleaner-agent.py"
#define InstallSubDir "WebZoneBW\CleanerAgent"

[Setup]
AppId={{7C3A1F20-8B4E-4D2A-9F1C-6E3D5B7A9C2E}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={localappdata}\{#InstallSubDir}
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
LicenseFile=../LICENSE
InfoBeforeFile=../installer/README.md
PrivilegesRequired=lowest
Compression=lzma
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64 x86
ArchitecturesInstallIn64BitMode=x64

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked
Name: "startup"; Description: "Start WEBZONEBW PC Cleaner Agent when Windows logs in"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; The Python agent source and any bundled dependencies
Source: "..\pc-cleaner\agent\pc-cleaner-agent.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\requirements-agent.txt"; DestDir: "{app}"; Flags: ignoreversion; isreadme

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autostart}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: startup
Name: "{desktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
; First run: show a readme/info, do NOT start the agent silently
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Remove the identity/token directory on uninstall? No — preserve user data.
; Type: dirifempty; Name: "{localappdata}\{#InstallSubDir}"

[Code]
function InitializeSetup(): Boolean;
begin
  Result := True;
end;

function CurStepChanged(CurStep: TSetupStep): Boolean;
begin
  Result := True;
end;

procedure CurUninstallChanged(CurUninstallAction: TUninstallAction);
begin
  ; No special handling
end;
