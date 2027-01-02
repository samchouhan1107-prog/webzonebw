; WEBZONEBW PC Cleaner Desktop — per-user Windows setup
; Build with: build-installer.bat from the pc-cleaner-desktop directory

#define MyAppName "WEBZONEBW PC Cleaner"
#define MyAppVersion "1.0.7"
#define MyAppPublisher "WEBZONEBW"
#define MyAppURL "https://webzonebw.in"
#define MyAppExeName "WEBZONEBW PC Cleaner.exe"

[Setup]
AppId={{7C3A12F0-4E2D-4B9A-8C1D-6F3E2A1B4C8D}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={localappdata}\Programs\{#MyAppName}
DefaultGroupName={#MyAppName}
UninstallDisplayName={#MyAppName}
UninstallDisplayIcon={app}\{#MyAppExeName}
LicenseFile=..\LICENSE
SetupIconFile=..\resources\icon.ico
OutputDir=..\dist\setup-1.0.7
OutputBaseFilename=WEBZONEBW-PC-Cleaner-Setup-1.0.7-x64
VersionInfoVersion=1.0.7.0
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppName} Setup
VersionInfoProductName={#MyAppName}
VersionInfoProductVersion={#MyAppVersion}
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
MinVersion=10.0
PrivilegesRequired=lowest
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
Uninstallable=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Files]
Source: "..\dist\candidate-1.0.7\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\README_DESKTOP.md"; DestDir: "{app}"; DestName: "README.txt"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Launch WEBZONEBW PC Cleaner"; Flags: nowait postinstall skipifsilent
