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

; ---------------------------------------------------------------------------
; Python 3.8+ prerequisite detection (hardened)
; ---------------------------------------------------------------------------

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
begin
  Result := True;
end;

procedure CurUninstallChanged(CurUninstallAction: TUninstallAction);
begin
  ; No special handling
end;
