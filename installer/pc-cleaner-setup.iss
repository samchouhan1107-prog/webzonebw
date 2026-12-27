; =========================================================================
; WEBZONEBW PC Cleaner — Windows Companion Agent Installer (Inno Setup)
; Phase 2 — Agent-initiated HTTPS polling architecture
;
; Build: iscc pc-cleaner-setup.iss
; =========================================================================

#define MyAppName "WEBZONEBW PC Cleaner Agent"
#define MyAppVersion "2.0.0"
#define MyAppPublisher "WEBZONEBW"
#define MyAppURL "https://webzonebw.in"
#define MyAppExeName "pc-cleaner-agent.py"
#define InstallSubDir "WebZoneBW\CleanerAgent"

[Setup]
AppId={{7C3A12F0-5B4E-4D9C-8F1A-2E3D4C5B6A78}}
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
InfoBeforeFile=../docs/PC_CLEANER_README.md
UninstallDisplayIcon={app}\{#MyAppExeName}
Compression=lzma
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest  ; Per-user install, no admin elevation required

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop icon"; GroupDescription: "Additional icons:"; Flags: unchecked
Name: "startup"; Description: "Start agent with Windows"; GroupDescription: "Agent behaviour:"; Flags: checkedunchecked

[Files]
Source: "..\pc-cleaner\agent\pc-cleaner-agent.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\docs\PC_CLEANER_AGENT_README.md"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{group}\WEBZONEBW Dashboard"; Filename: "https://webzonebw.in/pc-cleaner.html"

[Code]
function InitializeSetup(): Boolean;
begin
  Result := True;
end;

function CurStepChanged(CurStep: TSetupStep): Boolean;
var
  StartupFolder: string;
  Shortcut: IOTAHotkey;
begin
  Result := True;

  if CurStep = ssInstall then
  begin
    // Create startup shortcut if "Start with Windows" task is selected
    if IsTaskSelected("startup") then
    begin
      StartupFolder := ExpandConstant("{commonstartup}\") + "WebZoneBW PC Cleaner Agent.lnk";
      // Note: Inno Setup creates shortcuts via [Icons] section with Tasks parameter
    end;
  end;

  if CurStep = ssPostInstall then
  begin
    // Display post-install instructions
    MsgBox('Installation complete.' + #13#10 +
           'Next steps:' + #13#10 +
           '1. Open the WebZoneBW dashboard at https://webzonebw.in/pc-cleaner.html' + #13#10 +
           '2. Pair this device using the pairing code shown on the dashboard.' + #13#10 +
           '3. The agent will register and begin polling for commands over HTTPS.' + #13#10 +
           '4. No inbound ports are opened; the server never connects to your 127.0.0.1.',
           mbInformation, MB_OK);
  end;
end;

; =========================================================================
; Upgrade / rollback strategy:
;   - Same AppId ensures upgrades replace previous installation cleanly.
;   - Uninstaller removes files, shortcuts, and registry entries.
;   - User data (device identity file) is preserved across upgrades.
;   - Rollback: run the previous installer version; it will overwrite files.
; =========================================================================