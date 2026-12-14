; Gera o ConferidorInstalador.exe (Inno Setup 7). Instala só para o usuário, sem pedir administrador.
[Setup]
AppId=ConferidorNFe
AppName=Conferidor
AppVersion=0.1
DefaultDirName={localappdata}\Programs\Conferidor
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir=.
OutputBaseFilename=ConferidorInstalador
Compression=lzma2
SolidCompression=yes

[Languages]
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Files]
Source: "Abrir Conferidor.bat"; DestDir: "{app}"
Source: "C:\Program Files\nodejs\node.exe"; DestDir: "{app}\programa"; Flags: ignoreversion
Source: "busca.js"; DestDir: "{app}\programa"
Source: "index.html"; DestDir: "{app}\programa"
Source: "licenca-node.txt"; DestDir: "{app}\programa"

[Icons]
Name: "{autodesktop}\Conferidor"; Filename: "{app}\Abrir Conferidor.bat"
Name: "{autoprograms}\Conferidor"; Filename: "{app}\Abrir Conferidor.bat"

[Run]
; postinstall = caixinha "executar" já marcada na última tela
Filename: "{app}\Abrir Conferidor.bat"; Description: "Abrir o Conferidor agora"; Flags: postinstall shellexec nowait
