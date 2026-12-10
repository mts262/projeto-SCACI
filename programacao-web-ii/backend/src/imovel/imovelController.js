import prisma from "../database.js";
import { unlink } from "node:fs/promises";
import fs from "node:fs";

const URL_BASE_UPLOADS = "http://localhost:3000/uploads/";

const TIPOS_IMOVEL = ["casa_ape", "terreno"]; // CONFIRME: valores do enum imovel_tipo_imovel

// ---------- Helpers de conversão (no multipart, tudo chega como texto) ----------

const texto = (valor) => {
    const t = String(valor ?? "").trim();
    return t === "" ? null : t;
};

// Devolve null se vazio, NaN se não for número
const numero = (valor) => {
    const t = texto(valor);
    return t === null ? null : Number(t);
};

// Devolve null se vazio; evita problema de fuso horário
const data = (valor) => {
    const t = texto(valor);
    return t === null ? null : new Date(`${t}T00:00:00.000Z`);
};

/**
 * @author Matheus Pereira Rodrigues
 * 
 * Remove os arquivos enviados quando o cadastro não é concluído.
 * Ignora arquivos que já não existem, para não gerar um segundo erro.
 *
 * @param {Object} arquivos - Arquivos recebidos pelo Multer (req.files).
 * @returns {void}
 */
function excluirArquivosImovel(arquivos) {
    for (const campo of ["comprovante_posse", "certidao_matricula"]) {
        const arquivo = arquivos?.[campo]?.[0];

        if (arquivo && fs.existsSync(arquivo.path)) {
            fs.unlinkSync(arquivo.path);
        }
    }
}

/**
 * @author Matheus Pereira Rodrigues
 * 
 * Verifica se os campos obrigatórios (NOT NULL) do imóvel foram preenchidos.
 *
 * @param {Object} dados - Dados recebidos no corpo da requisição.
 * @param {Object} arquivos - Arquivos recebidos pelo Multer.
 * @returns {Array<string>} Nomes dos campos obrigatórios que não foram preenchidos.
 */
function verificarDadosImovel(dados, arquivos) {
    const obrigatorios = [
        "id_proprietario",
        "tipo_imovel",
        "matricula_imovel",
        "inscricao_iptu",
        "situacao_legal",
        "valor_venda",
        "cep",
        "logradouro",
        "numero",
        "bairro",
        "cidade",
        "uf"
    ];

    // Campos obrigatórios do tipo específico
    if (dados.tipo_imovel === "terreno") {
        obrigatorios.push("zona", "tipo_terreno");
    }

    if (dados.tipo_imovel === "casa_ape") {
        obrigatorios.push("valor_iptu_anual", "data_ultimo_iptu");
    }

    const faltando = obrigatorios.filter((campo) => texto(dados[campo]) === null);

    if (!arquivos?.comprovante_posse?.[0]) {
        faltando.push("comprovante_posse");
    }

    if (!arquivos?.certidao_matricula?.[0]) {
        faltando.push("certidao_matricula");
    }

    return faltando;
}

/**
 * 
 * @author Matheus Pereira Rodrigues
 * 
 * Valida o formato e os limites dos campos.
 *
 * @param {Object} dados - Dados recebidos no corpo da requisição.
 * @returns {Array<string>} Mensagens de erro encontradas (vazio se tudo estiver certo).
 */
function validarFormatoImovel(dados) {
    const erros = [];

    if (!TIPOS_IMOVEL.includes(dados.tipo_imovel)) {
        erros.push("Tipo de imóvel inválido.");
    }

    if (dados.tipo_imovel === "terreno") {
    if (!["rural", "urbana"].includes(dados.zona)) erros.push("Zona do terreno inválida.");
    if (!["rural", "loteamento"].includes(dados.tipo_terreno)) erros.push("Tipo de terreno inválido.");
}

    if (texto(dados.matricula_imovel).length > 30) erros.push("Matrícula deve ter no máximo 30 caracteres.");
    if (texto(dados.inscricao_iptu).length > 20) erros.push("Inscrição do IPTU deve ter no máximo 20 caracteres.");
    if (texto(dados.situacao_legal).length > 50) erros.push("Situação legal deve ter no máximo 50 caracteres.");

    if (!/^\d{8}$/.test(String(dados.cep).replace(/\D/g, ""))) erros.push("CEP deve ter 8 dígitos.");
    if (!/^[A-Za-z]{2}$/.test(texto(dados.uf))) erros.push("UF inválida.");

    // Valores em dinheiro (colunas DECIMAL(10,2))
    const LIMITE = 99999999.99;
    const venda = numero(dados.valor_venda);
    const minimo = numero(dados.valor_minimo_venda);
    const cotacao = numero(dados.cotacao_imovel);
    const area = numero(dados.area_total);

    if (!Number.isFinite(venda) || venda <= 0 || venda > LIMITE) {
        erros.push("Valor de venda inválido.");
    }
    if (minimo !== null && (!Number.isFinite(minimo) || minimo <= 0 || minimo > LIMITE)) {
        erros.push("Valor mínimo de venda inválido.");
    }
    if (Number.isFinite(venda) && Number.isFinite(minimo) && minimo !== null && minimo > venda) {
        erros.push("O valor mínimo não pode ser maior que o valor de venda.");
    }
    if (cotacao !== null && (!Number.isFinite(cotacao) || cotacao <= 0 || cotacao > LIMITE)) {
        erros.push("Cotação inválida.");
    }
    if (area !== null && (!Number.isFinite(area) || area <= 0 || area > 9999999.99)) {
        erros.push("Área total inválida.");
    }

    // Datas
    for (const campo of ["data_disponibilidade", "prazo_venda", "data_ultimo_iptu"]) {
        const d = data(dados[campo]);
        if (d !== null && Number.isNaN(d.getTime())) erros.push(`Data inválida em ${campo}.`);
    }

    // IPTU anual e condomínio aceitam zero
    for (const campo of ["valor_iptu_anual", "valor_condominio"]) {
        const n = numero(dados[campo]);
        if (n !== null && (!Number.isFinite(n) || n < 0)) erros.push(`Valor inválido em ${campo}.`);
    }

    return erros;
}

/**
 * @author Matheus Pereira Rodrigues
 * 
 * Cadastra um novo imóvel, o proprietário (se ainda não for proprietário)
 * e o registro do tipo específico (terreno ou casa/apartamento)
 * em uma única transação.
 *
 * @param {Object} req - Objeto de requisição do Express (espera `req.body` e `req.files`).
 * @param {Object} res - Objeto de resposta do Express.
 * @returns {Promise<Object>} Retorna o status HTTP e os dados do imóvel criado.
 */
async function cadastrarImovel(req, res) {
    const dados = req.body ?? {};
    const arquivos = req.files;

    const faltando = verificarDadosImovel(dados, arquivos);

    if (faltando.length > 0) {
        excluirArquivosImovel(arquivos);
        return res.status(400).json({ erro: `Preencha todos os campos obrigatórios! (${faltando.join(", ")})` });
    }

    const errosFormato = validarFormatoImovel(dados);

    if (errosFormato.length > 0) {
        excluirArquivosImovel(arquivos);
        return res.status(400).json({ erro: errosFormato.join(" ") });
    }

    try {
        const idProprietario = Number(dados.id_proprietario);
        const matricula = texto(dados.matricula_imovel);

        // Valida se o cliente proprietário existe
        const cliente = await prisma.cliente.findUnique({
            where: { id_cliente: idProprietario }
        });

        if (!cliente) {
            excluirArquivosImovel(arquivos);
            return res.status(404).json({ erro: "Cliente proprietário não encontrado!" });
        }

        // Valida matrícula duplicada
        const imovelExistente = await prisma.imovel.findUnique({
            where: { matricula_imovel: matricula }
        });

        if (imovelExistente) {
            excluirArquivosImovel(arquivos);
            return res.status(409).json({ erro: "Existe um imóvel cadastrado com esses dados!" });
        }

        // URLs dos arquivos salvos pelo Multer
        const posse = arquivos.comprovante_posse[0];
        const matriculaDoc = arquivos.certidao_matricula[0];

        const urlPosse = `http://localhost:3000/uploads/comprovantes-posse/${posse.filename}`;
        const urlMatricula = `http://localhost:3000/uploads/comprovantes-matricula/${matriculaDoc.filename}`;

        const resultado = await prisma.$transaction(async (tx) => {

            // 1. Proprietário: cria só se esse cliente ainda não for proprietário
            // (se já for, mantém os dados que ele já tem)
            const proprietarioExistente = await tx.proprietario.findUnique({
                where: { id_cliente: idProprietario }
            });

            if (!proprietarioExistente) {
                await tx.proprietario.create({
                    data: {
                        id_cliente: idProprietario,
                        prazo_venda: data(dados.prazo_venda),                       
                        observacao: texto(dados.observacao_proprietario)            
                    }
                });
            }

            // 2. Imóvel
            const imovel = await tx.imovel.create({
                data: {
                    tipo_imovel: dados.tipo_imovel,
                    matricula_imovel: matricula,
                    inscricao_iptu: texto(dados.inscricao_iptu),
                    situacao_legal: texto(dados.situacao_legal),
                    descricao_imovel: texto(dados.descricao_imovel),
                    area_total: numero(dados.area_total),
                    data_disponibilidade: data(dados.data_disponibilidade),
                    valor_venda: numero(dados.valor_venda),
                    valor_minimo_venda: numero(dados.valor_minimo_venda),
                    cotacao_imovel: numero(dados.cotacao_imovel),
                    observacao: texto(dados.observacao),
                    url_comprovante_posse: urlPosse,
                    url_certidao_matricula: urlMatricula,
                    cep: String(dados.cep).replace(/\D/g, ""),
                    logradouro: texto(dados.logradouro),
                    numero: texto(dados.numero),
                    complemento: texto(dados.complemento),
                    bairro: texto(dados.bairro),
                    cidade: texto(dados.cidade),
                    uf: texto(dados.uf).toUpperCase(),
                    id_proprietario: idProprietario
                }
            });

            // 3. Registro do tipo específico
            // CONFIRME: nomes das tabelas e das colunas
            if (dados.tipo_imovel === "terreno") {
                await tx.terreno.create({
                    data: {
                        id_imovel: imovel.id_imovel,
                        zona: texto(dados.zona),
                        tipo_terreno: texto(dados.tipo_terreno)
                    }
                });
            } else {
                await tx.casa_ape.create({
                    data: {
                        id_imovel: imovel.id_imovel,
                        valor_iptu_anual: numero(dados.valor_iptu_anual),
                        data_ultimo_iptu: data(dados.data_ultimo_iptu),
                        valor_condominio: numero(dados.valor_condominio)
                    }
                });
            }

            return await tx.imovel.findUnique({
                where: { id_imovel: imovel.id_imovel },
                include: {
                    proprietario: true,
                    casa_ape: true,
                    terreno: true
                }
            });
        });

        return res.status(201).json({ imovel: resultado });

    } catch (error) {
        excluirArquivosImovel(arquivos);

        // Duas requisições simultâneas com a mesma matrícula: o banco barra a segunda
        if (error.code === "P2002") {
            return res.status(409).json({ erro: "Existe um imóvel cadastrado com esses dados!" });
        }

        return res.status(500).json({ erro: "Erro ao inserir no banco", detalhes: error.message });
    }
}

/**
 * @author Ian
 *
 * Converte um parâmetro (rota ou corpo) em um ID numérico válido (INT UNSIGNED).
 *
 * @param {string} parametro - Valor recebido em `req.params`.
 * @returns {number|null} O ID numérico ou null se for inválido.
 */
function obterIdNumerico(parametro) {
    if (!/^\d+$/.test(String(parametro ?? ""))) {
        return null;
    }
    const id = Number(parametro);
    return id >= 1 && id <= 4_294_967_295 ? id : null;
}

/**
 * @author Ian
 *
 * Normaliza um campo de texto. Valores ausentes ou vazios viram null.
 *
 * @param {*} valor - Valor recebido no corpo da requisição.
 * @returns {string|null|undefined} Texto sem espaços nas pontas, null se vazio ou undefined se o tipo for inválido.
 */
function normalizarTexto(valor) {
    if (valor === undefined || valor === null) {
        return null;
    }
    if (typeof valor !== "string") {
        return undefined;
    }
    return valor.trim() || null;
}

/**
 * @author Ian
 *
 * Valida uma data no formato AAAA-MM-DD e a converte para Date (UTC).
 *
 * @param {*} valor - Valor recebido no corpo da requisição.
 * @returns {{ data: Date|null }|{ invalida: true }} A data convertida, null se vazia, ou a marcação de inválida.
 */
function converterData(valor) {
    const texto = normalizarTexto(valor);
    if (texto === null) {
        return { data: null };
    }
    if (texto === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(texto) || texto.slice(0, 4) < "1000") {
        return { invalida: true };
    }
    const data = new Date(`${texto}T00:00:00.000Z`);
    if (Number.isNaN(data.getTime()) || data.toISOString().slice(0, 10) !== texto) {
        return { invalida: true };
    }
    return { data };
}

/**
 * @author Ian
 *
 * Valida e normaliza os dados de um imóvel, do proprietário e da subtabela do tipo
 * (casa_ape ou terreno), respeitando os tamanhos e precisões do esquema do banco.
 *
 * @param {Object} corpo - Corpo da requisição (campos em snake_case, como no FormData da tela de imóvel).
 * @returns {{ dados: Object }|{ erro: string }} Os dados separados em `imovel`, `proprietario`,
 *          `casa_ape` e `terreno`, ou uma mensagem de erro.
 */
function validarDadosImovel(corpo) {
    if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) {
        return { erro: "Informe os dados do imóvel." };
    }

    if (!["casa_ape", "terreno"].includes(corpo.tipo_imovel)) {
        return { erro: "Informe o tipo do imóvel: casa_ape ou terreno." };
    }

    const imovel = { tipo_imovel: corpo.tipo_imovel };

    // [campo, tamanho máximo, obrigatório]
    const camposTexto = [
        ["matricula_imovel", 30, true],
        ["situacao_legal", 50, true],
        ["inscricao_iptu", 20, true],
        ["logradouro", 100, true],
        ["numero", 10, true],
        ["bairro", 100, true],
        ["cidade", 100, true],
        ["complemento", 50, false],
        ["descricao_imovel", 255, false],
        ["observacao", 255, false]
    ];
    for (const [campo, limite, obrigatorio] of camposTexto) {
        const valor = normalizarTexto(corpo[campo]);
        if (valor === undefined || (valor !== null && valor.length > limite)) {
            return { erro: `O campo ${campo} deve ter até ${limite} caracteres.` };
        }
        if (obrigatorio && valor === null) {
            return { erro: `O campo ${campo} é obrigatório.` };
        }
        imovel[campo] = valor;
    }

    const uf = normalizarTexto(corpo.uf);
    if (!uf || !/^[A-Za-z]{2}$/.test(uf)) {
        return { erro: "Informe a UF com duas letras." };
    }
    imovel.uf = uf.toUpperCase();

    const cep = typeof corpo.cep === "string" ? corpo.cep.replace(/\D/g, "") : "";
    if (cep.length !== 8) {
        return { erro: "Informe um CEP com 8 dígitos." };
    }
    imovel.cep = cep;

    // [campo, limite, obrigatório] — limites conforme DECIMAL do esquema
    const camposDecimais = [
        ["valor_venda", 99_999_999.99, true],
        ["valor_minimo_venda", 99_999_999.99, false],
        ["cotacao_imovel", 99_999_999.99, false],
        ["area_total", 9_999_999.99, false]
    ];
    for (const [campo, limite, obrigatorio] of camposDecimais) {
        const resultado = validarDecimal(corpo[campo], campo, limite, { obrigatorio });
        if (resultado.erro) {
            return resultado;
        }
        imovel[campo] = resultado.valor;
    }

    if (imovel.valor_minimo_venda !== null &&
        Number(imovel.valor_minimo_venda) > Number(imovel.valor_venda)) {
        return { erro: "O valor mínimo de venda não pode ser maior que o valor de venda." };
    }

    const disponibilidade = converterData(corpo.data_disponibilidade);
    if (disponibilidade.invalida) {
        return { erro: "Informe a data de disponibilidade no formato AAAA-MM-DD." };
    }
    imovel.data_disponibilidade = disponibilidade.data;

    // Proprietário (opcional no esquema)
    let proprietario = null;
    const idProprietarioTexto = normalizarTexto(
        typeof corpo.id_proprietario === "number" ? String(corpo.id_proprietario) : corpo.id_proprietario
    );
    if (idProprietarioTexto === undefined) {
        return { erro: "Selecione um proprietário válido." };
    }
    if (idProprietarioTexto !== null) {
        const idProprietario = obterIdNumerico(idProprietarioTexto);
        if (idProprietario === null) {
            return { erro: "Selecione um proprietário válido." };
        }

        const prazoVenda = converterData(corpo.prazo_venda);
        if (prazoVenda.invalida) {
            return { erro: "Informe o prazo de venda no formato AAAA-MM-DD." };
        }

        const observacaoProprietario = normalizarTexto(corpo.observacao_proprietario);
        if (observacaoProprietario === undefined ||
            (observacaoProprietario !== null && observacaoProprietario.length > 255)) {
            return { erro: "A observação do proprietário deve ter até 255 caracteres." };
        }

        proprietario = {
            id_cliente: idProprietario,
            prazo_venda: prazoVenda.data,
            observacao: observacaoProprietario
        };
    }
    imovel.id_proprietario = proprietario?.id_cliente ?? null;

    // Subtabela conforme o tipo
    let casaApe = null;
    let terreno = null;
    if (imovel.tipo_imovel === "casa_ape") {
        const iptu = validarDecimal(corpo.valor_iptu_anual, "valor_iptu_anual", 9_999.99,
            { obrigatorio: true, permiteZero: true });
        if (iptu.erro) {
            return iptu;
        }

        const condominio = validarDecimal(corpo.valor_condominio, "valor_condominio", 9_999.99,
            { permiteZero: true });
        if (condominio.erro) {
            return condominio;
        }

        const ultimoIptu = converterData(corpo.data_ultimo_iptu);
        if (ultimoIptu.invalida || ultimoIptu.data === null) {
            return { erro: "Informe a data do último IPTU no formato AAAA-MM-DD." };
        }
        const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
        if (ultimoIptu.data.toISOString().slice(0, 10) > hoje) {
            return { erro: "A data do último IPTU não pode ser uma data futura." };
        }

        casaApe = {
            valor_iptu_anual: iptu.valor,
            valor_condominio: condominio.valor,
            data_ultimo_iptu: ultimoIptu.data
        };
    } else {
        if (!["rural", "urbana"].includes(corpo.zona)) {
            return { erro: "Informe a zona do terreno: rural ou urbana." };
        }
        if (!["rural", "loteamento"].includes(corpo.tipo_terreno)) {
            return { erro: "Informe o tipo do terreno: rural ou loteamento." };
        }
        terreno = { zona: corpo.zona, tipo_terreno: corpo.tipo_terreno };
    }

    return { dados: { imovel, proprietario, casa_ape: casaApe, terreno } };
}

/**
 * @author Ian
 *
 * Valida um valor decimal com até duas casas, dentro do limite da coluna.
 *
 * @param {*} recebido - Valor recebido no corpo da requisição.
 * @param {string} campo - Nome do campo, usado na mensagem de erro.
 * @param {number} limite - Maior valor aceito pela coluna DECIMAL.
 * @param {{ obrigatorio?: boolean, permiteZero?: boolean }} opcoes - Regras do campo.
 * @returns {{ valor: string|null }|{ erro: string }} O valor como texto (para o Prisma Decimal) ou o erro.
 */
function validarDecimal(recebido, campo, limite, { obrigatorio = false, permiteZero = false } = {}) {
    const valor = typeof recebido === "string" ? recebido.trim() : recebido;
    if (valor === undefined || valor === null || valor === "") {
        return obrigatorio ? { erro: `O campo ${campo} é obrigatório.` } : { valor: null };
    }

    const minimoOk = permiteZero ? Number(valor) >= 0 : Number(valor) > 0;
    if (!["string", "number"].includes(typeof valor) ||
        !/^\d+(\.\d{1,2})?$/.test(String(valor)) ||
        !minimoOk || Number(valor) > limite) {
        const minimo = permiteZero ? "maior ou igual a zero" : "maior que zero";
        return { erro: `O campo ${campo} deve ser ${minimo}, até ${limite}, com até duas casas decimais.` };
    }
    return { valor: String(valor) };
}

/**
 * @author Ian
 *
 * Remove do disco os arquivos enviados pelo multer (ignora os que já não existem).
 *
 * @param {Array<Object>} arquivos - Lista de arquivos com a propriedade `path`.
 * @returns {Promise<void>}
 */
async function removerArquivos(arquivos) {
    for (const arquivo of arquivos) {
        if (!arquivo?.path) {
            continue;
        }
        try {
            await unlink(arquivo.path);
        } catch (erro) {
            if (erro.code !== "ENOENT") {
                console.error("Erro ao remover arquivo do imóvel:", erro);
            }
        }
    }
}

/**
 * @author Ian
 *
 * Converte a URL pública de um arquivo enviado no caminho relativo dele em disco.
 *
 * @param {string} url - URL salva no banco (ex.: http://localhost:3000/uploads/comprovantes-posse/arquivo.pdf).
 * @returns {string|null} Caminho relativo (ex.: uploads/comprovantes-posse/arquivo.pdf) ou null se não for um upload local.
 */
function caminhoArquivoPorUrl(url) {
    if (typeof url !== "string" || !url.startsWith(URL_BASE_UPLOADS)) {
        return null;
    }
    const relativo = url.slice(URL_BASE_UPLOADS.length);
    if (!/^[\w-]+\/[\w.-]+$/.test(relativo) || relativo.includes("..")) {
        return null;
    }
    return `uploads/${relativo}`;
}

/**
 * @author Ian
 *
 * Busca um único imóvel pelo seu ID, com proprietário, casa/apartamento e terreno.
 * Também devolve os dados do proprietário "achatados" (nome_proprietario, prazo_venda,
 * observacao_proprietario) para facilitar o preenchimento das telas.
 *
 * @param {Object} req - Objeto de requisição do Express (espera `req.params.id_imovel` ou `req.params.id`).
 * @param {Object} res - Objeto de resposta do Express.
 * @returns {Promise<Object>} Retorna `{ imovel }` ou um erro 400/404/500.
 */
async function buscarImovelPorID(req, res) {
    const id = obterIdNumerico(req.params.id_imovel ?? req.params.id);
    if (id === null) {
        return res.status(400).json({ erro: "O ID fornecido deve ser um número válido." });
    }

    try {
        const imovel = await prisma.imovel.findUnique({
            where: { id_imovel: id },
            include: {
                casa_ape: true,
                terreno: true,
                proprietario: {
                    include: {
                        cliente: {
                            select: {
                                nome: true,
                                cpf_cnpj: true
                            }
                        }
                    }
                }
            }
        });

        if (!imovel) {
            return res.status(404).json({ erro: "Imóvel não encontrado!" });
        }

        return res.status(200).json({
            imovel: {
                ...imovel,
                nome_proprietario: imovel.proprietario?.cliente?.nome ?? null,
                cpf_cnpj_proprietario: imovel.proprietario?.cliente?.cpf_cnpj ?? null,
                prazo_venda: imovel.proprietario?.prazo_venda ?? null,
                observacao_proprietario: imovel.proprietario?.observacao ?? null
            }
        });
    } catch (erro) {
        console.error("Erro ao buscar imóvel por ID:", erro);
        return res.status(500).json({
            erro: "Erro interno ao buscar o imóvel.",
            detalhes: erro.message
        });
    }
}

/**
 * @author Ian
 *
 * Edita um imóvel, incluindo o proprietário (prazo de venda e observação) e os dados
 * específicos do tipo. Se o tipo mudar (casa_ape ↔ terreno), o registro da subtabela
 * antiga é removido e o da nova é criado, tudo na mesma transação.
 * O comprovante de posse e a certidão de matrícula são opcionais: se vierem novos,
 * substituem os anteriores, que são apagados do disco após a gravação.
 *
 * @param {Object} req - Objeto de requisição do Express (espera `req.params.id_imovel`, `req.body` e opcionalmente `req.files`).
 * @param {Object} res - Objeto de resposta do Express.
 * @returns {Promise<Object>} Retorna `{ imovel }` atualizado ou um erro 400/404/409/500.
 */
async function editarImovel(req, res) {
    const arquivoPosse = req.files?.comprovante_posse?.[0];
    const arquivoMatricula = req.files?.certidao_matricula?.[0];
    const arquivosNovos = [arquivoPosse, arquivoMatricula].filter(Boolean);
    let atualizado = false;

    try {
        const id = obterIdNumerico(req.params.id_imovel ?? req.params.id);
        if (id === null) {
            return res.status(400).json({ erro: "O ID fornecido deve ser um número válido." });
        }

        if (arquivosNovos.some((arquivo) => arquivo.size === 0)) {
            return res.status(400).json({ erro: "O arquivo enviado está vazio." });
        }

        const { dados, erro } = validarDadosImovel(req.body);
        if (erro) {
            return res.status(400).json({ erro });
        }

        const imovelExistente = await prisma.imovel.findUnique({
            where: { id_imovel: id },
            select: { url_comprovante_posse: true, url_certidao_matricula: true }
        });
        if (!imovelExistente) {
            return res.status(404).json({ erro: "Imóvel não encontrado!" });
        }

        const dadosImovel = { ...dados.imovel };
        if (arquivoPosse) {
            dadosImovel.url_comprovante_posse =
                `${URL_BASE_UPLOADS}comprovantes-posse/${arquivoPosse.filename}`;
        }
        if (arquivoMatricula) {
            dadosImovel.url_certidao_matricula =
                `${URL_BASE_UPLOADS}certidoes-matricula/${arquivoMatricula.filename}`;
        }

        const imovel = await prisma.$transaction(async (tx) => {
            if (dados.proprietario) {
                const { id_cliente, ...dadosProprietario } = dados.proprietario;
                await tx.proprietario.upsert({
                    where: { id_cliente },
                    update: dadosProprietario,
                    create: dados.proprietario
                });
            }

            await tx.imovel.update({
                where: { id_imovel: id },
                data: dadosImovel
            });

            // Mantém só a subtabela do tipo atual
            if (dados.imovel.tipo_imovel === "casa_ape") {
                await tx.terreno.deleteMany({ where: { id_imovel: id } });
                await tx.casa_ape.upsert({
                    where: { id_imovel: id },
                    update: dados.casa_ape,
                    create: { ...dados.casa_ape, id_imovel: id }
                });
            } else {
                await tx.casa_ape.deleteMany({ where: { id_imovel: id } });
                await tx.terreno.upsert({
                    where: { id_imovel: id },
                    update: dados.terreno,
                    create: { ...dados.terreno, id_imovel: id }
                });
            }

            return tx.imovel.findUnique({
                where: { id_imovel: id },
                include: { casa_ape: true, terreno: true, proprietario: true }
            });
        });
        atualizado = true;

        // Arquivos substituídos só são apagados depois que a gravação deu certo
        const caminhosAntigos = [];
        if (arquivoPosse) {
            caminhosAntigos.push(caminhoArquivoPorUrl(imovelExistente.url_comprovante_posse));
        }
        if (arquivoMatricula) {
            caminhosAntigos.push(caminhoArquivoPorUrl(imovelExistente.url_certidao_matricula));
        }
        await removerArquivos(caminhosAntigos.filter(Boolean).map((caminho) => ({ path: caminho })));

        return res.status(200).json({ imovel });
    } catch (erro) {
        if (erro.code === "P2002") {
            return res.status(409).json({ erro: "Já existe outro imóvel cadastrado com essa matrícula." });
        }
        if (erro.code === "P2003") {
            return res.status(404).json({ erro: "Proprietário (cliente) não encontrado." });
        }
        if (erro.code === "P2025") {
            return res.status(404).json({ erro: "Imóvel não encontrado!" });
        }

        console.error("Erro ao editar imóvel:", erro);
        return res.status(500).json({
            erro: "Não foi possível editar o imóvel.",
            detalhes: erro.message
        });
    } finally {
        if (!atualizado) {
            await removerArquivos(arquivosNovos);
        }
    }
}

/**
 * @author Ian
 *
 * Lista imóveis e pesquisa pela matrícula, nome do proprietário, bairro ou cidade.
 * O parâmetro opcional `req.query.q` contém o texto digitado na tela de pesquisa;
 * sem ele, todos os imóveis são retornados.
 *
 * @param {Object} req - Objeto de requisição do Express (espera opcionalmente `req.query.q`).
 * @param {Object} res - Objeto de resposta do Express.
 * @returns {Promise<Object>} Lista de `{ id_imovel, matricula, proprietario, bairro, cidade }` ou um erro 400/500.
 */
async function pesquisarImovel(req, res) {
    const consulta = req.query.q;
    if (consulta !== undefined && typeof consulta !== "string") {
        return res.status(400).json({ erro: "Informe apenas um texto para a pesquisa." });
    }

    const termo = consulta?.trim();
    const where = {};
    if (termo) {
        where.OR = [
            { matricula_imovel: { contains: termo } },
            { bairro: { contains: termo } },
            { cidade: { contains: termo } },
            { proprietario: { is: { cliente: { is: { nome: { contains: termo } } } } } }
        ];
    }

    try {
        const imoveis = await prisma.imovel.findMany({
            where,
            select: {
                id_imovel: true,
                matricula_imovel: true,
                bairro: true,
                cidade: true,
                tipo_imovel: true,
                proprietario: {
                    select: {
                        cliente: { select: { nome: true } }
                    }
                }
            },
            orderBy: { id_imovel: "desc" }
        });

        const resultado = imoveis.map((imovel) => ({
            id_imovel: imovel.id_imovel,
            matricula: imovel.matricula_imovel,
            proprietario: imovel.proprietario?.cliente?.nome ?? "",
            bairro: imovel.bairro,
            cidade: imovel.cidade,
            tipo_imovel: imovel.tipo_imovel
        }));

        return res.status(200).json(resultado);
    } catch (erro) {
        console.error("Erro ao pesquisar imóveis:", erro);
        return res.status(500).json({ erro: "Não foi possível pesquisar os imóveis." });
    }
}

/**
 * @author Davi Oliveira Ferreira Santos
 * Exclui um imóvel pelo ID, removendo subtabelas vinculadas e arquivos locais
 * (comprovante de posse e certidão de matrícula) após a exclusão no banco.
 *
 * @param {Object} req - Objeto de requisição do Express (espera `req.params.id_imovel` ou `req.params.id`).
 * @param {Object} res - Objeto de resposta do Express.
 * @returns {Promise<Object>} Retorna `{ mensagem }` em caso de sucesso ou erro 400/404/409/500.
 */
async function excluirImovel(req, res) {
    const id = obterIdNumerico(req.params.id_imovel ?? req.params.id);
    if (id === null) {
        return res.status(400).json({ erro: "O ID fornecido deve ser um número válido." });
    }

    try {
        const imovelExistente = await prisma.imovel.findUnique({
            where: { id_imovel: id },
            select: {
                id_imovel: true,
                url_comprovante_posse: true,
                url_certidao_matricula: true
            }
        });

        if (!imovelExistente) {
            return res.status(404).json({ erro: "Imóvel não encontrado!" });
        }

        await prisma.$transaction(async (tx) => {
            await tx.casa_ape.deleteMany({ where: { id_imovel: id } });
            await tx.terreno.deleteMany({ where: { id_imovel: id } });
            await tx.imovel.delete({ where: { id_imovel: id } });
        });

        const caminhosArquivos = [
            caminhoArquivoPorUrl(imovelExistente.url_comprovante_posse),
            caminhoArquivoPorUrl(imovelExistente.url_certidao_matricula)
        ]
            .filter(Boolean)
            .map((caminho) => ({ path: caminho }));

        await removerArquivos(caminhosArquivos);

        return res.status(200).json({ mensagem: "Imóvel excluído com sucesso!" });
    } catch (erro) {
        if (erro.code === "P2025") {
            return res.status(404).json({ erro: "Imóvel não encontrado!" });
        }

        if (erro.code === 'P2003') {
            return res.status(409).json({
                erro: 'Não é possível excluir este imóvel, pois existem registros vinculados a ele em outras partes do sistema.'
            });
        }

        console.error("Erro ao excluir imóvel:", erro);
        return res.status(500).json({
            erro: "Não foi possível excluir o imóvel.",
            detalhes: erro.message
        });
    }
}

export { cadastrarImovel, buscarImovelPorID, editarImovel, pesquisarImovel, excluirImovel };
