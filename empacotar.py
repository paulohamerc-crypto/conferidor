# Gera o ContadorCertoInstalador.exe. Rodar nesta pasta: python empacotar.py "C:\\caminho\\ISCC.exe"
# O ISCC vem no Inno Setup 7: https://github.com/jrsoftware/issrc/releases
import subprocess, sys
CSC = r'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'  # já vem no Windows
subprocess.run(['node', 'busca.js', '--teste'], check=True)
subprocess.run([CSC, '/nologo', '/codepage:65001', '/win32icon:selo.ico', '/out:CLIQUE AQUI para abrir.exe', 'abrir.cs'], check=True)
subprocess.run([sys.argv[1], '/Qp', 'instalador.iss'], check=True)
