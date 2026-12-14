; Gera o ContadorCertoInstalador.exe (Inno Setup 7). Instala só para o usuário, sem pedir administrador.
[Setup]
AppId=ContadorCertoNotas
AppName=Contador Certo
SetupIconFile=selo.ico
AppVersion=0.1
DefaultDirName={localappdata}\Programs\ContadorCerto
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir=.
OutputBaseFilename=ContadorCertoInstalador
Compression=lzma2
SolidCompression=yes

[Languages]
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Files]
Source: "CLIQUE AQUI para abrir.exe"; DestDir: "{app}"
Source: "C:\Program Files\nodejs\node.exe"; DestDir: "{app}\programa"; Flags: ignoreversion
Source: "busca.js"; DestDir: "{app}\programa"
Source: "index.html"; DestDir: "{app}\programa"
Source: "licenca-node.txt"; DestDir: "{app}\programa"

[Icons]
Name: "{autodesktop}\Contador Certo"; Filename: "{app}\CLIQUE AQUI para abrir.exe"
Name: "{autoprograms}\Contador Certo"; Filename: "{app}\CLIQUE AQUI para abrir.exe"

[Run]
; postinstall = caixinha "executar" já marcada na última tela
Filename: "{app}\CLIQUE AQUI para abrir.exe"; Description: "Abrir o Contador Certo agora"; Flags: postinstall shellexec nowait
