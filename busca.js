// Busca NF-e na Distribuição DF-e (Ambiente Nacional) com o certificado A1 do cliente.
// Uso:    node --use-system-ca busca.js certificado.pfx CNPJ UF [homologacao]
// Teste:  node busca.js --teste
'use strict';
const fs = require('fs'), path = require('path'), https = require('https'), zlib = require('zlib');

const UF = {RO:11,AC:12,AM:13,RR:14,PA:15,AP:16,TO:17,MA:21,PI:22,CE:23,RN:24,PB:25,PE:26,AL:27,SE:28,BA:29,MG:31,ES:32,RJ:33,SP:35,PR:41,SC:42,RS:43,MS:50,MT:51,GO:52,DF:53};
const NS = 'http://www.portalfiscal.inf.br/nfe';

const envelope = (amb, uf, cnpj, nsu) =>
  `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>` +
  `<nfeDistDFeInteresse xmlns="${NS}/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg><distDFeInt xmlns="${NS}" versao="1.01">` +
  `<tpAmb>${amb}</tpAmb><cUFAutor>${uf}</cUFAutor><CNPJ>${cnpj}</CNPJ><distNSU><ultNSU>${nsu}</ultNSU></distNSU>` +
  `</distDFeInt></nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>`;

function ler(xml) {
  const tag = n => xml.match(new RegExp(`<${n}>([^<]*)</${n}>`))?.[1] ?? '';
  const docs = [...xml.matchAll(/<docZip\s+NSU="(\d+)"\s+schema="([\w.]+)"[^>]*>([^<]+)<\/docZip>/g)]
    .map(([, nsu, schema, b64]) => ({nsu, tipo: schema.split('_')[0], xml: zlib.gunzipSync(Buffer.from(b64, 'base64'))}));
  return {cStat: tag('cStat'), motivo: tag('xMotivo'), ultNSU: tag('ultNSU'), maxNSU: tag('maxNSU'), docs};
}

function enviar(host, agent, corpo) {
  return new Promise((ok, erro) => {
    const req = https.request({host, agent, method: 'POST', path: '/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx', timeout: 60000,
      headers: {'Content-Type': `application/soap+xml; charset=utf-8; action="${NS}/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse"`,
        'Content-Length': Buffer.byteLength(corpo)}}, res => {
      const partes = [];
      res.on('data', p => partes.push(p));
      res.on('end', () => res.statusCode === 200 ? ok(Buffer.concat(partes).toString()) : erro(new Error(`Receita respondeu HTTP ${res.statusCode}`)));
    });
    req.on('timeout', () => req.destroy(new Error('A Receita demorou demais para responder')));
    req.on('error', erro);
    req.end(corpo);
  });
}

// Lê a senha sem mostrar na tela; ela não é gravada em lugar nenhum.
function pedirSenha() {
  return new Promise(ok => {
    const rl = require('readline').createInterface({input: process.stdin, output: process.stdout, terminal: true});
    rl.question('Senha do certificado: ', s => { rl.close(); process.stdout.write('\n'); ok(s); });
    rl._writeToOutput = t => { if (t.startsWith('Senha')) process.stdout.write(t); };
  });
}

async function main([pfx, cnpj = '', sigla = '', ambiente]) {
  cnpj = cnpj.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const uf = UF[sigla.toUpperCase()];
  if (!pfx || !/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || !uf)
    throw new Error('Uso: node --use-system-ca busca.js certificado.pfx CNPJ UF [homologacao]');
  const hom = ambiente === 'homologacao';
  const agent = new https.Agent({pfx: fs.readFileSync(pfx), passphrase: await pedirSenha(), keepAlive: true});
  const pasta = path.join(__dirname, 'notas', cnpj + (hom ? '-homologacao' : ''));
  fs.mkdirSync(pasta, {recursive: true});
  const marca = path.join(pasta, 'ultimo_nsu.txt');
  let nsu = fs.existsSync(marca) ? fs.readFileSync(marca, 'utf8').trim() : '0'.repeat(15), total = 0;

  for (;;) {
    const r = ler(await enviar(hom ? 'hom1.nfe.fazenda.gov.br' : 'www1.nfe.fazenda.gov.br', agent, envelope(hom ? 2 : 1, uf, cnpj, nsu)));
    if (r.cStat !== '138') { console.log(`${r.cStat}: ${r.motivo}`); break; } // 137 = nada novo, 656 = consultou demais
    for (const d of r.docs) fs.writeFileSync(path.join(pasta, `${d.nsu}-${d.tipo}.xml`), d.xml);
    total += r.docs.length;
    nsu = r.ultNSU;
    fs.writeFileSync(marca, nsu); // grava depois dos arquivos: se cair no meio, baixa de novo sem perder nota
    if (nsu >= r.maxNSU) break;
  }
  agent.destroy();
  console.log(`${total} documento(s) salvos em ${pasta}. Sem nota nova, espere 1 hora antes de consultar de novo.`);
}

function teste() {
  const assert = require('assert');
  const zip = zlib.gzipSync('<resNFe/>').toString('base64');
  const r = ler(`<retDistDFeInt><cStat>138</cStat><xMotivo>ok</xMotivo><ultNSU>000000000000001</ultNSU><maxNSU>000000000000001</maxNSU>` +
    `<loteDistDFeInt><docZip NSU="000000000000001" schema="resNFe_v1.01.xsd">${zip}</docZip></loteDistDFeInt></retDistDFeInt>`);
  assert.strictEqual(r.cStat, '138');
  assert.strictEqual(r.docs[0].tipo, 'resNFe');
  assert.strictEqual(String(r.docs[0].xml), '<resNFe/>');
  assert.ok(envelope(2, 50, '12345678000195', '0'.repeat(15)).includes('<cUFAutor>50</cUFAutor>'));
  console.log('TESTE OK');
}

if (process.argv[2] === '--teste') teste();
else main(process.argv.slice(2)).catch(e => {
  const dica = /mac verify/i.test(e.message) ? 'Senha do certificado incorreta.'
    : /unsupported/i.test(e.message) ? 'Certificado com criptografia antiga: exporte o .pfx de novo pelo Windows com AES256-SHA256.'
    : e.message;
  console.error('Erro: ' + dica);
  process.exitCode = 1;
});
