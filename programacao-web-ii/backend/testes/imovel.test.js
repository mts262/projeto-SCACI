import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { access, mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as aguardar } from 'node:timers/promises';
import { criarBancoImovelEmMemoria } from './helpers/bancoImovelEmMemoria.js';

const backend = fileURLToPath(new URL('../', import.meta.url));
const banco = criarBancoImovelEmMemoria();
globalThis.__prismaTesteImovel = banco.prisma;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith('/database.js')) {
      return { url: 'data:text/javascript,export default globalThis.__prismaTesteImovel', shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});

let servidor;
let base;
let arquivosAntes;
const subpastas = ['comprovantes-posse', 'certidoes-matricula'];
const arquivosAntigos = [];

async function listarArquivos() {
  const arquivos = [];
  for (const pasta of subpastas) {
    const diretorio = path.join(backend, 'uploads', pasta);
    await mkdir(diretorio, { recursive: true });
    arquivos.push(...(await readdir(diretorio)).map(nome => path.join(diretorio, nome)));
  }
  return arquivos.sort();
}

function dadosValidos(alteracoes = {}) {
  return {
    tipo_imovel: 'casa_ape', id_proprietario: '1', matricula_imovel: 'MAT-001',
    situacao_legal: 'Regular', inscricao_iptu: 'IPTU-1', valor_venda: '300000.00',
    valor_minimo_venda: '250000.00', cep: '45000-000', logradouro: 'Rua alterada',
    numero: '20', bairro: 'Centro', cidade: 'Vitória da Conquista', uf: 'ba',
    valor_iptu_anual: '500.00', data_ultimo_iptu: '2020-01-01', valor_condominio: '0',
    ...alteracoes
  };
}

async function editar(dados = dadosValidos(), { id = '1', arquivos = [], json = false } = {}) {
  let body;
  const headers = {};
  if (json) {
    body = JSON.stringify(dados);
    headers['Content-Type'] = 'application/json';
  } else {
    body = new FormData();
    for (const [chave, valor] of Object.entries(dados)) body.append(chave, valor);
    for (const arquivo of arquivos) body.append(arquivo.campo, new Blob([arquivo.conteudo ?? '%PDF-1.4 teste'], { type: arquivo.tipo ?? 'application/pdf' }), arquivo.nome ?? 'documento.pdf');
  }
  const resposta = await fetch(`${base}/imovel/${id}`, { method: 'PUT', body, headers });
  return { status: resposta.status, dados: await resposta.json() };
}

async function esperarRemocao(arquivo) {
  for (let tentativa = 0; tentativa < 100; tentativa++) {
    try { await access(arquivo); } catch { return; }
    await aguardar(10);
  }
  assert.fail(`Arquivo não foi removido: ${arquivo}`);
}

before(async () => {
  arquivosAntes = await listarArquivos();
  const { default: app } = await import('../src/app.js');
  servidor = app.listen(0, '127.0.0.1');
  await new Promise(resolve => servidor.once('listening', resolve));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
beforeEach(() => banco.resetar());
after(async () => {
  await new Promise(resolve => servidor.close(resolve));
  hooks.deregister();
  delete globalThis.__prismaTesteImovel;
  for (const arquivo of await listarArquivos()) {
    if (!arquivosAntes.includes(arquivo)) await unlink(arquivo).catch(() => {});
  }
});

test('consulta carrega proprietário, casa e documentos no contrato da edição', async () => {
  const resposta = await fetch(`${base}/imovel/1`);
  const { imovel } = await resposta.json();
  assert.equal(resposta.status, 200);
  assert.equal(imovel.nome_proprietario, 'Proprietária de teste');
  assert.equal(imovel.casa_ape.valor_iptu_anual, '500');
  assert.equal(imovel.terreno, null);
  assert.match(imovel.url_comprovante_posse, /original\.pdf$/);
});

test('edição multipart preserva documentos quando não há substituição e persiste os dados', async () => {
  const antes = banco.obterEstado().imoveis[1];
  const resposta = await editar();
  assert.equal(resposta.status, 200);
  assert.equal(resposta.dados.imovel.uf, 'BA');
  assert.equal(resposta.dados.imovel.cep, '45000000');
  assert.equal(resposta.dados.imovel.nome_proprietario, 'Proprietária de teste');
  assert.equal(resposta.dados.imovel.url_comprovante_posse, antes.url_comprovante_posse);
  assert.equal(resposta.dados.imovel.url_certidao_matricula, antes.url_certidao_matricula);
  const consulta = await (await fetch(`${base}/imovel/1`)).json();
  assert.equal(consulta.imovel.valor_venda, '300000.00');
  assert.equal(consulta.imovel.logradouro, 'Rua alterada');
});

test('edição JSON troca de casa para terreno e de terreno para casa, sem subtabela antiga', async () => {
  let resposta = await editar(dadosValidos({ tipo_imovel: 'terreno', zona: 'urbana', tipo_terreno: 'loteamento', id_proprietario: '2' }), { json: true });
  assert.equal(resposta.status, 200);
  assert.equal(resposta.dados.imovel.casa_ape, null);
  assert.equal(resposta.dados.imovel.terreno.zona, 'urbana');
  assert.equal(resposta.dados.imovel.nome_proprietario, 'Outro proprietário');
  resposta = await editar();
  assert.equal(resposta.status, 200);
  assert.equal(resposta.dados.imovel.terreno, null);
  assert.equal(resposta.dados.imovel.casa_ape.valor_condominio, '0');
});

for (const id of ['0', 'abc', '-1', '1.5', '4294967296']) {
  test(`rejeita ID inválido ${id} na consulta e edição`, async () => {
    assert.equal((await fetch(`${base}/imovel/${id}`)).status, 400);
    assert.equal((await editar(dadosValidos(), { id })).status, 400);
  });
}

test('retorna 404 para imóvel inexistente', async () => {
  assert.equal((await fetch(`${base}/imovel/999`)).status, 404);
  assert.equal((await editar(dadosValidos(), { id: '999' })).status, 404);
});

for (const [rotulo, alteracoes] of [
  ['matrícula vazia', { matricula_imovel: '' }],
  ['valor negativo', { valor_venda: '-1' }],
  ['valor acima da precisão', { valor_venda: '100000000' }],
  ['mais de duas casas', { valor_venda: '1.234' }],
  ['mínimo maior que venda', { valor_minimo_venda: '400000' }],
  ['CEP inválido', { cep: '123' }],
  ['UF inválida', { uf: 'Bahia' }],
  ['data inexistente', { data_ultimo_iptu: '2024-02-30' }],
  ['data futura de IPTU', { data_ultimo_iptu: '9999-12-31' }],
  ['IPTU acima da precisão', { valor_iptu_anual: '10000' }],
  ['condomínio acima da precisão', { valor_condominio: '10000' }],
  ['terreno sem zona', { tipo_imovel: 'terreno', tipo_terreno: 'rural' }]
]) {
  test(`rejeita ${rotulo} sem alterar os dados`, async () => {
    const antes = banco.obterEstado();
    assert.equal((await editar(dadosValidos(alteracoes))).status, 400);
    assert.deepEqual(banco.obterEstado(), antes);
  });
}

test('matrícula duplicada retorna 409 e não altera imóvel nem proprietário', async () => {
  banco.alterarEstado(estado => { estado.imoveis[2] = { ...estado.imoveis[1], id_imovel: 2, matricula_imovel: 'OUTRA' }; });
  const antes = banco.obterEstado();
  assert.equal((await editar(dadosValidos({ matricula_imovel: 'OUTRA', observacao_proprietario: 'Não deve salvar' }))).status, 409);
  assert.deepEqual(banco.obterEstado(), antes);
});

test('proprietário inexistente retorna 404 e mantém os dados', async () => {
  const antes = banco.obterEstado();
  assert.equal((await editar(dadosValidos({ id_proprietario: '999' }))).status, 404);
  assert.deepEqual(banco.obterEstado(), antes);
});

test('rejeita arquivo vazio, tipo inválido, campo inesperado e arquivo maior que 5 MB', async () => {
  for (const [arquivo, status] of [
    [{ campo: 'comprovante_posse', conteudo: '' }, 400],
    [{ campo: 'comprovante_posse', tipo: 'text/plain', nome: 'arquivo.txt' }, 400],
    [{ campo: 'arquivo_desconhecido' }, 400],
    [{ campo: 'comprovante_posse', conteudo: new Uint8Array(5 * 1024 * 1024 + 1) }, 413]
  ]) {
    assert.equal((await editar(dadosValidos(), { arquivos: [arquivo] })).status, status);
  }
});

test('substitui documentos, remove anteriores após salvar e disponibiliza o novo arquivo', async () => {
  const nome = `teste-${randomUUID()}.pdf`;
  for (const [pasta, campo] of [['comprovantes-posse', 'url_comprovante_posse'], ['certidoes-matricula', 'url_certidao_matricula']]) {
    const arquivo = path.join(backend, 'uploads', pasta, nome);
    await writeFile(arquivo, '%PDF-1.4 antigo');
    arquivosAntigos.push(arquivo);
    banco.alterarEstado(estado => { estado.imoveis[1][campo] = `http://localhost:3000/uploads/${pasta}/${nome}`; });
  }
  const resposta = await editar(dadosValidos(), { arquivos: [{ campo: 'comprovante_posse' }, { campo: 'certidao_matricula' }] });
  assert.equal(resposta.status, 200);
  for (const arquivo of arquivosAntigos) await esperarRemocao(arquivo);
  for (const campo of ['url_comprovante_posse', 'url_certidao_matricula']) {
    const caminho = new URL(resposta.dados.imovel[campo]).pathname;
    const documento = await fetch(`${base}${caminho}`);
    assert.equal(documento.status, 200);
    assert.equal(await documento.text(), '%PDF-1.4 teste');
  }
});

test('falha na transação preserva banco e arquivos antigos e remove os novos uploads', async () => {
  const antes = banco.obterEstado();
  const arquivosAntesDaFalha = await listarArquivos();
  banco.falharSubtipo('P2003');
  const resposta = await editar(dadosValidos({ observacao_proprietario: 'Não deve salvar' }), { arquivos: [{ campo: 'comprovante_posse' }] });
  assert.equal(resposta.status, 404);
  assert.deepEqual(banco.obterEstado(), antes);
  for (let i = 0; i < 100 && JSON.stringify(await listarArquivos()) !== JSON.stringify(arquivosAntesDaFalha); i++) await aguardar(10);
  assert.deepEqual(await listarArquivos(), arquivosAntesDaFalha);
});
