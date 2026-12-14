// Busca NF-e, CT-e e NFS-e nacional emitidos contra o CNPJ, com o certificado A1 do cliente.
// Não busca NFC-e nem NFS-e de prefeituras fora do padrão nacional.
// Uso:    node --use-system-ca busca.js certificado.pfx CNPJ UF [homologacao]
// Teste:  node busca.js --teste
'use strict';
const fs = require('fs'), path = require('path'), https = require('https'), zlib = require('zlib');

const UF = {RO:11,AC:12,AM:13,RR:14,PA:15,AP:16,TO:17,MA:21,PI:22,CE:23,RN:24,PB:25,PE:26,AL:27,SE:28,BA:29,MG:31,ES:32,RJ:33,SP:35,PR:41,SC:42,RS:43,MS:50,MT:51,GO:52,DF:53};
// NF-e e CT-e usam o mesmo serviço SOAP, com nomes diferentes.
const SOAP = {
  nfe: {Nome: 'NF-e', sv: 'NFeDistribuicaoDFe', ns: 'http://www.portalfiscal.inf.br/nfe', metodo: 'nfeDistDFeInteresse', dados: 'nfeDadosMsg', versao: '1.01', dominio: 'nfe.fazenda.gov.br'},
  cte: {Nome: 'CT-e', sv: 'CTeDistribuicaoDFe', ns: 'http://www.portalfiscal.inf.br/cte', metodo: 'cteDistDFeInteresse', dados: 'cteDadosMsg', versao: '1.00', dominio: 'cte.fazenda.gov.br'},
};

const envelope = (s, amb, uf, cnpj, nsu) =>
  `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>` +
  `<${s.metodo} xmlns="${s.ns}/wsdl/${s.sv}"><${s.dados}><distDFeInt xmlns="${s.ns}" versao="${s.versao}">` +
  `<tpAmb>${amb}</tpAmb><cUFAutor>${uf}</cUFAutor><CNPJ>${cnpj}</CNPJ><distNSU><ultNSU>${nsu}</ultNSU></distNSU>` +
  `</distDFeInt></${s.dados}></${s.metodo}></soap12:Body></soap12:Envelope>`;

const abrir = b64 => zlib.gunzipSync(Buffer.from(b64, 'base64'));

function ler(xml) {
  const tag = n => xml.match(new RegExp(`<${n}>([^<]*)</${n}>`))?.[1] ?? '';
  const docs = [...xml.matchAll(/<docZip\s+NSU="(\d+)"\s+schema="([\w.]+)"[^>]*>([^<]+)<\/docZip>/g)]
    .map(([, nsu, schema, b64]) => ({nsu, tipo: schema.split('_')[0], xml: abrir(b64)}));
  return {cStat: tag('cStat'), motivo: tag('xMotivo'), ultNSU: tag('ultNSU'), maxNSU: tag('maxNSU'), docs};
}

function lerNfse(texto) {
  const j = JSON.parse(texto);
  return {status: j.StatusProcessamento, erros: JSON.stringify(j.Erros ?? []),
    docs: (j.LoteDFe ?? []).map(d => ({nsu: Number(d.NSU), tipo: String(d.TipoDocumento ?? 'DOC').replace(/\W/g, ''), xml: abrir(d.ArquivoXml)}))};
}

function pedir(opcoes, corpo, aceitos = [200]) {
  return new Promise((ok, erro) => {
    const req = https.request({timeout: 60000, ...opcoes}, res => {
      const partes = [];
      res.on('data', p => partes.push(p));
      res.on('end', () => aceitos.includes(res.statusCode) ? ok(Buffer.concat(partes).toString()) : erro(new Error(`Resposta HTTP ${res.statusCode}`)));
    });
    req.on('timeout', () => req.destroy(new Error('O servidor demorou demais para responder')));
    req.on('error', erro);
    req.end(corpo);
  });
}

const gravarXml = (pasta, prefixo, docs) => docs.forEach(d => fs.writeFileSync(path.join(pasta, `${prefixo}-${d.nsu}-${d.tipo}.xml`), d.xml));
const lerMarca = (arq, inicial) => fs.existsSync(arq) ? fs.readFileSync(arq, 'utf8').trim() : inicial;

async function buscarSoap(chave, {agent, hom, uf, cnpj, pasta}) {
  const s = SOAP[chave], marca = path.join(pasta, `ultimo_nsu_${chave}.txt`);
  let nsu = lerMarca(marca, '0'.repeat(15)), total = 0;
  for (;;) {
    const corpo = envelope(s, hom ? 2 : 1, uf, cnpj, nsu);
    const r = ler(await pedir({agent, host: `${hom ? 'hom1' : 'www1'}.${s.dominio}`, method: 'POST', path: `/${s.sv}/${s.sv}.asmx`,
      headers: {'Content-Type': `application/soap+xml; charset=utf-8; action="${s.ns}/wsdl/${s.sv}/${s.metodo}"`, 'Content-Length': Buffer.byteLength(corpo)}}, corpo));
    if (r.cStat !== '138') { console.log(`${s.Nome}: ${r.cStat} ${r.motivo}`); break; } // 137 = nada novo, 656 = consultou demais
    gravarXml(pasta, chave, r.docs);
    total += r.docs.length;
    nsu = r.ultNSU;
    fs.writeFileSync(marca, nsu); // grava depois dos arquivos: se cair no meio, baixa de novo sem perder nota
    if (nsu >= r.maxNSU) break;
  }
  console.log(`${s.Nome}: ${total} documento(s) novo(s).`);
}

async function buscarNfse({agent, hom, cnpj, pasta}) {
  const marca = path.join(pasta, 'ultimo_nsu_nfse.txt');
  let nsu = Number(lerMarca(marca, '0')), total = 0;
  for (;;) {
    const r = lerNfse(await pedir({agent, host: hom ? 'adn.producaorestrita.nfse.gov.br' : 'adn.nfse.gov.br',
      path: `/contribuintes/DFe/${nsu}?cnpjConsulta=${cnpj}&lote=true`}, undefined, [200, 400, 404]));
    if (r.status === 'REJEICAO') { console.log(`NFS-e: rejeitado ${r.erros}`); break; }
    const ultimo = Math.max(nsu, ...r.docs.map(d => d.nsu));
    if (ultimo === nsu) break; // fim da fila
    gravarXml(pasta, 'nfse', r.docs);
    total += r.docs.length;
    nsu = ultimo;
    fs.writeFileSync(marca, String(nsu));
    await new Promise(ok => setTimeout(ok, 1000));
  }
  console.log(`NFS-e: ${total} documento(s) novo(s).`);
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
  const cert = {pfx: fs.readFileSync(pfx), passphrase: await pedirSenha()};
  require('tls').createSecureContext(cert); // falha aqui, uma vez, se o arquivo ou a senha estiverem errados
  const agent = new https.Agent({...cert, keepAlive: true});
  const pasta = path.join(__dirname, 'notas', cnpj + (hom ? '-homologacao' : ''));
  fs.mkdirSync(pasta, {recursive: true});
  const ctx = {agent, hom, uf, cnpj, pasta};
  // Uma fonte com problema não impede as outras.
  for (const [nome, buscar] of [['NF-e', () => buscarSoap('nfe', ctx)], ['CT-e', () => buscarSoap('cte', ctx)], ['NFS-e', () => buscarNfse(ctx)]]) {
    try { await buscar(); }
    catch (e) {
      if (/mac verify|unsupported/i.test(e.message)) throw e;
      console.log(`${nome}: falhou (${e.message})`);
      process.exitCode = 1;
    }
  }
  agent.destroy();
  console.log(`Arquivos em ${pasta}. Sem nota nova, espere 1 hora antes de consultar de novo.`);
}

function teste() {
  const assert = require('assert');
  const zip = zlib.gzipSync('<resNFe/>').toString('base64');
  const r = ler(`<retDistDFeInt><cStat>138</cStat><xMotivo>ok</xMotivo><ultNSU>000000000000001</ultNSU><maxNSU>000000000000001</maxNSU>` +
    `<loteDistDFeInt><docZip NSU="000000000000001" schema="resNFe_v1.01.xsd">${zip}</docZip></loteDistDFeInt></retDistDFeInt>`);
  assert.strictEqual(r.cStat, '138');
  assert.strictEqual(r.docs[0].tipo, 'resNFe');
  assert.strictEqual(String(r.docs[0].xml), '<resNFe/>');
  assert.ok(envelope(SOAP.nfe, 2, 50, '12345678000195', '0'.repeat(15)).includes('<cUFAutor>50</cUFAutor>'));
  assert.ok(envelope(SOAP.cte, 2, 50, '12345678000195', '0'.repeat(15)).includes('<cteDadosMsg>'));
  const n = lerNfse(JSON.stringify({StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteDFe: [{NSU: 7, TipoDocumento: 'NFSE', ArquivoXml: zip}]}));
  assert.strictEqual(n.docs[0].nsu, 7);
  assert.strictEqual(String(n.docs[0].xml), '<resNFe/>');
  console.log('TESTE OK');
}

if (process.argv[2] === '--teste') teste();
else main(process.argv.slice(2)).catch(e => {
  const dica = /mac verify/i.test(e.message) ? 'Senha do certificado incorreta.'
    : /unsupported/i.test(e.message) ? 'Certificado com criptografia antiga: exporte o .pfx de novo pelo Windows com AES256-SHA256.'
    : /not enough data|too long|wrong tag|asn1/i.test(e.message) ? 'O arquivo não é um certificado A1 (.pfx) válido.'
    : e.message;
  console.error('Erro: ' + dica);
  process.exitCode = 1;
});
