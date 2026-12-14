// Busca NF-e, CT-e e NFS-e nacional emitidos contra o CNPJ, com o certificado A1 do cliente.
// Não busca NFC-e nem NFS-e de prefeituras fora do padrão nacional.
// Tela:   node --use-system-ca busca.js          (abre no navegador)
// Linha:  node --use-system-ca busca.js certificado.pfx CNPJ UF [homologacao]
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

async function buscarSoap(chave, {agent, hom, uf, cnpj, pasta, log}) {
  const s = SOAP[chave], marca = path.join(pasta, `ultimo_nsu_${chave}.txt`);
  let nsu = lerMarca(marca, '0'.repeat(15)), total = 0;
  for (;;) {
    const corpo = envelope(s, hom ? 2 : 1, uf, cnpj, nsu);
    const r = ler(await pedir({agent, host: `${hom ? 'hom1' : 'www1'}.${s.dominio}`, method: 'POST', path: `/${s.sv}/${s.sv}.asmx`,
      headers: {'Content-Type': `application/soap+xml; charset=utf-8; action="${s.ns}/wsdl/${s.sv}/${s.metodo}"`, 'Content-Length': Buffer.byteLength(corpo)}}, corpo));
    if (r.cStat !== '138') { log(`${s.Nome}: ${r.cStat} ${r.motivo}`); break; } // 137 = nada novo, 656 = consultou demais
    gravarXml(pasta, chave, r.docs);
    total += r.docs.length;
    nsu = r.ultNSU;
    fs.writeFileSync(marca, nsu); // grava depois dos arquivos: se cair no meio, baixa de novo sem perder nota
    if (nsu >= r.maxNSU) break;
  }
  log(`${s.Nome}: ${total} documento(s) novo(s).`);
}

async function buscarNfse({agent, hom, cnpj, pasta, log}) {
  const marca = path.join(pasta, 'ultimo_nsu_nfse.txt');
  let nsu = Number(lerMarca(marca, '0')), total = 0;
  for (;;) {
    const r = lerNfse(await pedir({agent, host: hom ? 'adn.producaorestrita.nfse.gov.br' : 'adn.nfse.gov.br',
      path: `/contribuintes/DFe/${nsu}?cnpjConsulta=${cnpj}&lote=true`}, undefined, [200, 400, 404]));
    if (r.status === 'REJEICAO') { log(`NFS-e: rejeitado ${r.erros}`); break; }
    const ultimo = Math.max(nsu, ...r.docs.map(d => d.nsu));
    if (ultimo === nsu) break; // fim da fila
    gravarXml(pasta, 'nfse', r.docs);
    total += r.docs.length;
    nsu = ultimo;
    fs.writeFileSync(marca, String(nsu));
    await new Promise(ok => setTimeout(ok, 1000));
  }
  log(`NFS-e: ${total} documento(s) novo(s).`);
}

// Lê a senha sem mostrar na tela; ela não é gravada em lugar nenhum.
function pedirSenha() {
  return new Promise(ok => {
    const rl = require('readline').createInterface({input: process.stdin, output: process.stdout, terminal: true});
    rl.question('Senha do certificado: ', s => { rl.close(); process.stdout.write('\n'); ok(s); });
    rl._writeToOutput = t => { if (t.startsWith('Senha')) process.stdout.write(t); };
  });
}

const BASE = path.join(require('os').homedir(), 'Documents', 'Contador Certo');
const pastaDe = (cnpj, hom) => path.join(BASE, 'notas', cnpj + (hom ? '-homologacao' : ''));

function validar(cnpj = '', sigla = '') {
  cnpj = String(cnpj).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const uf = UF[String(sigla).toUpperCase()];
  if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || !uf) throw new Error('Confira o CNPJ (14 caracteres) e a sigla do estado.');
  return {cnpj, uf};
}

async function executar(cert, {cnpj, uf}, hom, log) {
  require('tls').createSecureContext(cert); // falha aqui, uma vez, se o arquivo ou a senha estiverem errados
  const agent = new https.Agent({...cert, keepAlive: true});
  const pasta = pastaDe(cnpj, hom);
  fs.mkdirSync(pasta, {recursive: true});
  const ctx = {agent, hom, uf, cnpj, pasta, log};
  let falhas = 0;
  // Uma fonte com problema não impede as outras.
  for (const [nome, buscar] of [['NF-e', () => buscarSoap('nfe', ctx)], ['CT-e', () => buscarSoap('cte', ctx)], ['NFS-e', () => buscarNfse(ctx)]]) {
    try { await buscar(); }
    catch (e) { log(`${nome}: falhou (${e.message})`); falhas++; }
  }
  agent.destroy();
  return {pasta, falhas};
}

const explicar = e => /mac verify/i.test(e.message) ? 'Senha do certificado incorreta.'
  : /unsupported/i.test(e.message) ? 'Certificado com criptografia antiga: exporte o .pfx de novo pelo Windows com AES256-SHA256.'
  : /not enough data|too long|wrong tag|asn1/i.test(e.message) ? 'O arquivo não é um certificado A1 (.pfx) válido.'
  : e.message;

async function main([pfx, cnpj, sigla, ambiente]) {
  const empresa = validar(cnpj, sigla);
  const cert = {pfx: fs.readFileSync(pfx), passphrase: await pedirSenha()};
  const r = await executar(cert, empresa, ambiente === 'homologacao', console.log);
  if (r.falhas) process.exitCode = 1;
  console.log(`Arquivos em ${r.pasta}. Sem nota nova, espere 1 hora antes de consultar de novo.`);
}

// Histórico: um arquivo por conferência em historico/CNPJ/AAAA-MM_data.json e os XMLs em historico/CNPJ/xml.
const ID = /^[A-Z0-9]{11,14}\/\d{4}-\d{2}_\d+$/;
const gravarJson = (arq, dados) => { fs.writeFileSync(arq + '.tmp', JSON.stringify(dados)); fs.renameSync(arq + '.tmp', arq); };
const lerRegistro = (base, id) => {
  if (!ID.test(id)) throw new Error('Registro inválido.');
  return JSON.parse(fs.readFileSync(path.join(base, id + '.json'), 'utf8'));
};

function listarHistorico(base) {
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base).flatMap(cnpj => fs.readdirSync(path.join(base, cnpj)).filter(n => n.endsWith('.json')).map(n => {
    const id = `${cnpj}/${n.slice(0, -5)}`, r = lerRegistro(base, id);
    return {id, cnpj, nome: r.nome, mes: r.mes, data: r.data, notas: r.notas.length, problemas: r.problemas.length, corrigidos: r.problemas.filter(p => p[6]).length};
  })).sort((a, b) => b.mes.localeCompare(a.mes) || b.data.localeCompare(a.data));
}

function guardarHistorico(base, {cnpj, nome, mes, nfe, notas, problemas, xmls}) {
  if (!/^[A-Z0-9]{11,14}$/.test(cnpj) || !/^\d{4}-\d{2}$/.test(mes) || ![notas, problemas, xmls].every(Array.isArray)) throw new Error('Dados da conferência incompletos.');
  const pasta = path.join(base, cnpj);
  fs.mkdirSync(path.join(pasta, 'xml'), {recursive: true});
  for (const xml of xmls) { // o nome sai do conteúdo: o mesmo XML nunca é guardado duas vezes
    const arq = path.join(pasta, 'xml', require('crypto').createHash('sha256').update(String(xml)).digest('hex').slice(0, 32) + '.xml');
    if (!fs.existsSync(arq)) fs.writeFileSync(arq, String(xml));
  }
  const ultimo = fs.readdirSync(pasta).filter(n => n.startsWith(mes + '_') && n.endsWith('.json')).sort().at(-1)?.slice(0, -5);
  const antes = ultimo && lerRegistro(base, `${cnpj}/${ultimo}`);
  const chave = p => JSON.stringify(p.slice(0, 6));
  if (antes && JSON.stringify(antes.notas) === JSON.stringify(notas) && antes.problemas.map(chave).join() === problemas.map(chave).join()) return {id: `${cnpj}/${ultimo}`, novo: false};
  // Conferiu de novo com notas a mais: guarda outro registro e mantém o que já estava corrigido.
  const feitos = new Map(antes?.problemas.map(p => [chave(p), p[6] || '']));
  const agora = new Date(), id = `${cnpj}/${mes}_${agora.getTime()}`;
  gravarJson(path.join(base, id + '.json'), {cnpj, nome, mes, nfe, data: agora.toISOString(), notas, problemas: problemas.map(p => [...p.slice(0, 6), feitos.get(chave(p)) ?? ''])});
  return {id, novo: true};
}

function marcarCorrigido(base, {id, indice, corrigido}) {
  const r = lerRegistro(base, id);
  if (!r.problemas[indice]) throw new Error('Item não encontrado.');
  r.problemas[indice][6] = corrigido ? new Date().toISOString() : '';
  gravarJson(path.join(base, id + '.json'), r);
  return {corrigido: r.problemas[indice][6]};
}

// Tela local: só este computador acessa (127.0.0.1) e só a página aberta por aqui conhece o código de acesso.
function painel() {
  const token = require('crypto').randomBytes(16).toString('hex');
  const servidor = require('http').createServer(async (req, res) => {
    const responder = (codigo, tipo, corpo) => { res.writeHead(codigo, {'Content-Type': tipo, 'Cache-Control': 'no-store'}); res.end(corpo); };
    const json = (codigo, dados) => responder(codigo, 'application/json; charset=utf-8', JSON.stringify(dados));
    if (req.headers.host !== `127.0.0.1:${servidor.address().port}`) return responder(403, 'text/plain', '');
    if (req.method === 'GET' && req.url.split('?')[0] === '/') return responder(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(__dirname, 'index.html')));
    if (req.method !== 'POST' || req.headers['x-token'] !== token) return responder(404, 'text/plain', '');
    try {
      const partes = []; let tamanho = 0;
      for await (const p of req) { if ((tamanho += p.length) > 3e8) throw new Error('Arquivos demais de uma vez. Separe por mês.'); partes.push(p); }
      const d = JSON.parse(Buffer.concat(partes).toString());
      const historico = path.join(BASE, 'historico');
      if (req.url === '/api/historico') return json(200, listarHistorico(historico));
      if (req.url === '/api/abrir') return json(200, lerRegistro(historico, String(d.id)));
      if (req.url === '/api/guardar') return json(200, guardarHistorico(historico, d));
      if (req.url === '/api/corrigido') return json(200, marcarCorrigido(historico, d));
      if (req.url === '/api/pasta') { fs.mkdirSync(BASE, {recursive: true}); require('child_process').spawn('explorer.exe', [BASE]).on('error', () => {}); return json(200, {}); }
      if (req.url !== '/api/buscar') return responder(404, 'text/plain', '');
      const empresa = validar(d.cnpj, d.uf), avisos = [];
      const r = await executar({pfx: Buffer.from(d.pfx, 'base64'), passphrase: d.senha}, empresa, false, m => avisos.push(m));
      const notas = fs.readdirSync(r.pasta).filter(n => n.endsWith('.xml')).map(n => ({nome: n, xml: fs.readFileSync(path.join(r.pasta, n), 'utf8')}));
      json(200, {avisos, notas, pasta: r.pasta});
    } catch (e) { json(400, {erro: explicar(e)}); }
  });
  servidor.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${servidor.address().port}/#${token}`;
    console.log(`Tela aberta no navegador. Se não abrir, copie o endereço:\n${url}\nDeixe esta janela aberta enquanto usar. Para sair, é só fechar.`);
    if (!process.env.SEM_NAVEGADOR) require('child_process').exec(`start "" "${url}"`);
  });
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
  const base = fs.mkdtempSync(path.join(require('os').tmpdir(), 'cc-')), p = ['erro', 'Loja', 'A', 'NCM inválido', 'Revisar', '1'];
  const dados = {cnpj: '12345678000195', nome: 'Loja', mes: '2026-12', nfe: 1, notas: [['NF-e', '1', 'Loja', '10']], problemas: [p], xmls: ['<a/>', '<a/>']};
  const g = guardarHistorico(base, dados);
  marcarCorrigido(base, {id: g.id, indice: 0, corrigido: true});
  assert.strictEqual(guardarHistorico(base, dados).novo, false); // nada mudou: não duplica
  while (Date.now() <= Number(g.id.split('_')[1])); // garante outro horário
  const g2 = guardarHistorico(base, {...dados, notas: [...dados.notas, ['NF-e', '2', 'Loja', '5']], problemas: [p, [...p.slice(0, 5), '2']]});
  const r2 = lerRegistro(base, g2.id);
  assert.ok(g2.novo && r2.problemas[0][6] && !r2.problemas[1][6]); // mantém só o que já estava corrigido
  assert.strictEqual(listarHistorico(base).length, 2);
  assert.strictEqual(fs.readdirSync(path.join(base, dados.cnpj, 'xml')).length, 1);
  assert.throws(() => lerRegistro(base, '../../segredo'));
  assert.throws(() => guardarHistorico(base, {...dados, cnpj: '../x'}));
  fs.rmSync(base, {recursive: true});
  console.log('TESTE OK');
}

if (process.argv[2] === '--teste') teste();
else if (process.argv.length < 3) painel();
else main(process.argv.slice(2)).catch(e => {
  console.error('Erro: ' + explicar(e));
  process.exitCode = 1;
});
