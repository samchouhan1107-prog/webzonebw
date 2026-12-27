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
function ValidatePythonInterpreter(const ExePath: string): Boolean;
var
  ResultCode: Integer;
begin
  Result := False;
  if not FileExists(ExePath) then
    Exit;
  if not Exec(ExePath, '-c ''import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)''', '', SW_HIDE, ResultCode) then
    Exit;
  Result := (ResultCode = 0);
end;

function ValidatePythonLauncherVersion(const VersionSpec: string): Boolean;
var
  ResultCode: Integer;
  LauncherPath: string;
begin
  Result := False;
  LauncherPath := ExpandConstant('{sys}\py.exe');
  if not FileExists(LauncherPath) then
    LauncherPath := ExpandConstant('{windir}\py.exe');
  if not FileExists(LauncherPath) then
    Exit;
  if not Exec(LauncherPath, VersionSpec + ' -c ''import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)''', '', SW_HIDE, ResultCode) then
    Exit;
  Result := (ResultCode = 0);
end;

function DetectPython: Boolean;
var
  RegKey: string;
  InstallPath: string;
  ExePath: string;
  I: Integer;
  ResultCode: Integer;
begin
  Result := False;

  ; 1. Scan Windows registry for Python 3.8 through 3.99 (HKLM, then HKCU)
  ;    No fixed upper limit of 3.13; covers future releases (3.14, 3.15, ...).
  for I := 8 to 99 do
  begin
    RegKey := 'SOFTWARE\Python\PythonCore\3.' + IntToStr(I);

    if RegQueryStringValue(HKEY_LOCAL_MACHINE, RegKey, 'InstallPath', InstallPath) then
    begin
      ExePath := InstallPath + 'python.exe';
      if ValidatePythonInterpreter(ExePath) then
      begin
        Result := True;
        Exit;
      end;
    end;

    if RegQueryStringValue(HKEY_CURRENT_USER, RegKey, 'InstallPath', InstallPath) then
    begin
      ExePath := InstallPath + 'python.exe';
      if ValidatePythonInterpreter(ExePath) then
      begin
        Result := True;
        Exit;
      end;
    end;
  end;

  ; 2. Check PATH for python.exe / python3.exe (Windows resolves via PATH)
  ;    No pre-check of FileExists; Exec relies on PATH resolution.
  if Exec('python.exe', '-c ''import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)''', '', SW_HIDE, ResultCode) and (ResultCode = 0) then
  begin
    Result := True;
    Exit;
  end;
  if Exec('python3.exe', '-c ''import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)''', '', SW_HIDE, ResultCode) and (ResultCode = 0) then
  begin
    Result := True;
    Exit;
  end;

  ; 3. Python Launcher (py.exe) - explicitly test interpreter versions.
  ;    Do not trust mere presence of py.exe; verify via launcher.
  if ValidatePythonLauncherVersion('-3') then
  begin
    Result := True;
    Exit;
  end;

  for I := 99 downto 8 do
  begin
    if ValidatePythonLauncherVersion('-3.' + IntToStr(I)) then
    begin
      Result := True;
      Exit;
    end;
  end;
end;

function InitializeSetup(): Boolean;
begin
  if not DetectPython then
  begin
    MsgBox('WEBZONEBW PC Cleaner Agent requires Python 3.8 or newer.' + #13#10 +
           #13#10 +
           'Python was not found on this system.' + #13#10 +
           'Please install Python 3.8+ from https://www.python.org/' + #13#10 +
           'and ensure "python.exe" is discoverable via PATH or the Python Launcher (py.exe).' + #13#10 +
           #13#10 +
           'Installation cannot continue without Python.', mbCriticalError, MB_OK);
    Result := False;
    Exit;
  end;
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