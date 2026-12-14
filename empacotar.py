# Gera o ContadorCerto.zip: abridor com o selo + Node.js oficial + programa. Rodar nesta pasta: python empacotar.py
import pathlib, subprocess, zipfile
NOME = 'CLIQUE AQUI para abrir.exe'
CSC = r'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'  # já vem no Windows
subprocess.run([CSC, '/nologo', '/codepage:65001', '/win32icon:selo.ico', '/out:' + NOME, 'abrir.cs'], check=True)
with zipfile.ZipFile('ContadorCerto.zip', 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    z.write(NOME)
    z.write(pathlib.Path(r'C:\Program Files\nodejs\node.exe'), 'programa/node.exe')
    for n in ('busca.js', 'index.html', 'licenca-node.txt'):
        z.write(n, 'programa/' + n)
