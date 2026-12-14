# Gera o Conferidor.zip com o Node.js oficial junto. Rodar nesta pasta: python empacotar.py
import pathlib, zipfile
node = pathlib.Path(r'C:\Program Files\nodejs\node.exe')
with zipfile.ZipFile('Conferidor.zip', 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    z.write('Abrir Conferidor.bat')
    z.write(node, 'programa/node.exe')
    z.write('licenca-node.txt', 'programa/licenca-node.txt')
    for n in ('busca.js', 'index.html'):
        z.write(n, 'programa/' + n)
