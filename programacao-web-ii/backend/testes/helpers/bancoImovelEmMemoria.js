// Substituto do Prisma nos testes HTTP: não conecta nem altera um banco real.
export function criarBancoImovelEmMemoria() {
  let estado;
  let erroSubtipo = null;

  function resetar() {
    erroSubtipo = null;
    estado = {
      clientes: {
        1: { id_cliente: 1, nome: 'Proprietária de teste', cpf_cnpj: '11122233344' },
        2: { id_cliente: 2, nome: 'Outro proprietário', cpf_cnpj: '22233344455' }
      },
      proprietarios: { 1: { id_cliente: 1, prazo_venda: null, observacao: 'Original' } },
      imoveis: {
        1: {
          id_imovel: 1, tipo_imovel: 'casa_ape', id_proprietario: 1,
          matricula_imovel: 'MAT-001', situacao_legal: 'Regular', inscricao_iptu: 'IPTU-1',
          valor_venda: '250000', valor_minimo_venda: '200000', cotacao_imovel: null,
          area_total: '100', descricao_imovel: 'Casa de teste', observacao: null,
          data_disponibilidade: null, cep: '45000000', logradouro: 'Rua de teste',
          numero: '10', bairro: 'Centro', cidade: 'Vitória da Conquista', uf: 'BA', complemento: null,
          url_comprovante_posse: 'http://localhost:3000/uploads/comprovantes-posse/original.pdf',
          url_certidao_matricula: 'http://localhost:3000/uploads/certidoes-matricula/original.pdf'
        }
      },
      casas: { 1: { id_imovel: 1, valor_iptu_anual: '500', data_ultimo_iptu: new Date('2020-01-01'), valor_condominio: '0' } },
      terrenos: {}
    };
  }

  function falha(code) { return Object.assign(new Error('Falha simulada no banco'), { code }); }

  function modelos(dados) {
    function subtipo(tabela) {
      return {
        async deleteMany({ where }) { delete dados[tabela][where.id_imovel]; return { count: 1 }; },
        async upsert({ where, update, create }) {
          if (erroSubtipo) throw falha(erroSubtipo);
          const id = where.id_imovel;
          dados[tabela][id] = dados[tabela][id] ? { ...dados[tabela][id], ...update } : { ...create };
          return dados[tabela][id];
        }
      };
    }
    return {
      imovel: {
        async findUnique({ where, select, include }) {
          const imovel = dados.imoveis[where.id_imovel];
          if (!imovel) return null;
          if (select) return Object.fromEntries(Object.keys(select).map(campo => [campo, imovel[campo]]));
          const resultado = { ...imovel };
          if (include?.casa_ape) resultado.casa_ape = dados.casas[where.id_imovel] ?? null;
          if (include?.terreno) resultado.terreno = dados.terrenos[where.id_imovel] ?? null;
          if (include?.proprietario) {
            const dono = dados.proprietarios[imovel.id_proprietario];
            resultado.proprietario = dono ? { ...dono } : null;
            if (dono && include.proprietario.include?.cliente) {
              resultado.proprietario.cliente = dados.clientes[dono.id_cliente];
            }
          }
          return structuredClone(resultado);
        },
        async update({ where, data }) {
          if (!dados.imoveis[where.id_imovel]) throw falha('P2025');
          if (Object.values(dados.imoveis).some(imovel => imovel.id_imovel !== where.id_imovel && imovel.matricula_imovel === data.matricula_imovel)) throw falha('P2002');
          if (data.id_proprietario && !dados.proprietarios[data.id_proprietario]) throw falha('P2003');
          dados.imoveis[where.id_imovel] = { ...dados.imoveis[where.id_imovel], ...data };
          return dados.imoveis[where.id_imovel];
        }
      },
      proprietario: {
        async upsert({ where, update, create }) {
          if (!dados.clientes[where.id_cliente]) throw falha('P2003');
          dados.proprietarios[where.id_cliente] = dados.proprietarios[where.id_cliente]
            ? { ...dados.proprietarios[where.id_cliente], ...update } : { ...create };
          return dados.proprietarios[where.id_cliente];
        }
      },
      casa_ape: subtipo('casas'),
      terreno: subtipo('terrenos')
    };
  }

  const prisma = {
    get imovel() { return modelos(estado).imovel; },
    cliente: { async findMany() { return Object.values(estado.clientes); } },
    async $transaction(executar) {
      const temporario = structuredClone(estado);
      const resultado = await executar(modelos(temporario));
      estado = temporario;
      return resultado;
    }
  };
  resetar();
  return {
    prisma, resetar,
    obterEstado: () => structuredClone(estado),
    alterarEstado: alterar => alterar(estado),
    falharSubtipo: code => { erroSubtipo = code; }
  };
}
