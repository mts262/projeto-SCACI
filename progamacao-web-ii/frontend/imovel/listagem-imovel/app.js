const PAGINA_TAMANHO = 11;

const ROTA_EDITAR_IMOVEL = "../editar-imovel/index.html";
const ROTA_EXCLUIR_IMOVEL = "../excluir-imovel/index.html";

async function carregarImoveis() {
    const resposta = await fetch("http://localhost:3000/imoveis");

    if (!resposta.ok) {
        throw new Error("Falha ao carregar imóveis");
    }

    return await resposta.json();
}

const corpoTabela = document.querySelector("#corpo-tabela");
const resumoTabela = document.querySelector("#resumo-tabela");
const paginacao = document.querySelector("#paginacao");
const dialogoAviso = document.querySelector("#dialogo-aviso");
const mensagemAviso = document.querySelector("#mensagem-aviso");

let imoveis = [];
let paginaAtual = 1;

function escaparHtml(valor = "") {
    return String(valor)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function obterNomeProprietario(imovel) {
    return (
        imovel.proprietario_nome ||
        imovel.nome_proprietario ||
        imovel.proprietario?.nome ||
        imovel.proprietario ||
        "—"
    );
}

function obterBairro(imovel) {
    return (
        imovel.bairro ||
        imovel.endereco_bairro ||
        imovel.endereco?.bairro ||
        "—"
    );
}

function obterMatricula(imovel) {
    return (
        imovel.matricula_imovel ||
        imovel.matricula ||
        "—"
    );
}

function obterIdImovel(imovel) {
    return imovel.id_imovel ?? imovel.id;
}

function totalPaginas() {
    return Math.max(1, Math.ceil(imoveis.length / PAGINA_TAMANHO));
}

function fecharMenuAcoes() {
    const menuAberto = corpoTabela.querySelector(".row-actions__menu:not([hidden])");

    if (!menuAberto) {
        return;
    }

    menuAberto.hidden = true;
    const botao = menuAberto.parentElement.querySelector(".row-actions__button");
    botao.setAttribute("aria-expanded", "false");
}

function posicionarMenuAcoes(botao, menu) {
    const area = botao.getBoundingClientRect();
    const margem = 8;

    const esquerda = Math.max(margem, area.right - menu.offsetWidth);
    const acimaDoBotao = area.bottom + menu.offsetHeight + margem > window.innerHeight;

    menu.style.left = `${esquerda}px`;
    menu.style.top = acimaDoBotao
        ? `${area.top - menu.offsetHeight - 4}px`
        : `${area.bottom + 4}px`;
}

function mostrarAviso(mensagem) {
    if (!dialogoAviso || !mensagemAviso) {
        return;
    }

    mensagemAviso.textContent = mensagem;
    dialogoAviso.showModal();
}

function renderizarTabela() {
    if (!imoveis.length) {
        corpoTabela.innerHTML = '<tr><td colspan="4" class="empty-state">Nenhum imóvel cadastrado.</td></tr>';
        resumoTabela.textContent = "Exibindo 0 de 0 imóveis";
        return;
    }

    const inicio = (paginaAtual - 1) * PAGINA_TAMANHO;
    const pagina = imoveis.slice(inicio, inicio + PAGINA_TAMANHO);

    corpoTabela.innerHTML = pagina.map((imovel) => {
        const proprietario = obterNomeProprietario(imovel);
        const bairro = obterBairro(imovel);
        const matricula = obterMatricula(imovel);
        const idImovel = obterIdImovel(imovel);

        return `
          <tr>
            <td>${escaparHtml(proprietario)}</td>
            <td>${escaparHtml(bairro)}</td>
            <td>${escaparHtml(matricula)}</td>
            <td class="row-actions">
              <button
                type="button"
                class="row-actions__button"
                data-acao="abrir-menu"
                aria-haspopup="true"
                aria-expanded="false"
                aria-label="Ações para imóvel matrícula ${escaparHtml(matricula)}"
              >⋯</button>
              <div class="row-actions__menu" hidden>
                <button type="button" data-acao="editar" data-id-imovel="${escaparHtml(idImovel)}">
                  Editar
                </button>
                <button type="button" data-acao="excluir" data-id-imovel="${escaparHtml(idImovel)}">
                  Excluir
                </button>
              </div>
            </td>
          </tr>
        `;
    }).join("");

    resumoTabela.textContent = `Exibindo ${pagina.length} de ${imoveis.length} imóveis`;
}

function renderizarPaginacao() {
    const total = totalPaginas();

    if (imoveis.length <= PAGINA_TAMANHO) {
        paginacao.innerHTML = "";
        return;
    }

    const anteriorDesabilitado = paginaAtual === 1;
    const proximoDesabilitado = paginaAtual === total;

    let botoes = `
      <button
        type="button"
        class="page-button${anteriorDesabilitado ? " is-disabled" : ""}"
        data-pagina="${paginaAtual - 1}"
        aria-label="Página anterior"
        ${anteriorDesabilitado ? "disabled" : ""}
      >‹</button>
    `;

    for (let pagina = 1; pagina <= total; pagina += 1) {
        const ativa = pagina === paginaAtual;

        botoes += `
          <button
            type="button"
            class="page-button${ativa ? " is-active" : ""}"
            data-pagina="${pagina}"
            aria-label="Página ${pagina}"
            ${ativa ? 'aria-current="page"' : ""}
          >${pagina}</button>
        `;
    }

    botoes += `
      <button
        type="button"
        class="page-button${proximoDesabilitado ? " is-disabled" : ""}"
        data-pagina="${paginaAtual + 1}"
        aria-label="Próxima página"
        ${proximoDesabilitado ? "disabled" : ""}
      >›</button>
    `;

    paginacao.innerHTML = botoes;
}

function irParaPagina(pagina) {
    const destino = Math.min(Math.max(pagina, 1), totalPaginas());

    if (destino === paginaAtual) {
        return;
    }

    paginaAtual = destino;
    renderizarTabela();
    renderizarPaginacao();
}

corpoTabela.addEventListener("click", (evento) => {
    const botao = evento.target.closest("[data-acao]");

    if (!botao) {
        return;
    }

    const acao = botao.dataset.acao;

    if (acao === "abrir-menu") {
        const menu = botao.parentElement.querySelector(".row-actions__menu");
        const estavaAberto = !menu.hidden;

        fecharMenuAcoes();

        if (!estavaAberto) {
            menu.hidden = false;
            botao.setAttribute("aria-expanded", "true");
            posicionarMenuAcoes(botao, menu);
        }

        return;
    }

    fecharMenuAcoes();

    const idImovel = botao.dataset.idImovel;

    if (acao === "editar") {
        window.location.href = `${ROTA_EDITAR_IMOVEL}?id=${encodeURIComponent(idImovel)}`;
        return;
    }

    if (acao === "excluir") {
        window.location.href = `${ROTA_EXCLUIR_IMOVEL}?id=${encodeURIComponent(idImovel)}`;
    }
});

paginacao.addEventListener("click", (evento) => {
    const botao = evento.target.closest("[data-pagina]");

    if (!botao || botao.disabled) {
        return;
    }

    fecharMenuAcoes();
    irParaPagina(Number(botao.dataset.pagina));
});

document.addEventListener("click", (evento) => {
    if (!evento.target.closest(".row-actions")) {
        fecharMenuAcoes();
    }
});

document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape") {
        fecharMenuAcoes();
    }
});

window.addEventListener("scroll", fecharMenuAcoes, true);
window.addEventListener("resize", fecharMenuAcoes);

carregarImoveis()
    .then((lista) => {
        imoveis = Array.isArray(lista) ? lista : [];
        renderizarTabela();
        renderizarPaginacao();
    })
    .catch(() => {
        imoveis = [];
        corpoTabela.innerHTML = '<tr><td colspan="4" class="empty-state">Não foi possível carregar os imóveis.</td></tr>';
        resumoTabela.textContent = "Exibindo 0 de 0 imóveis";
        paginacao.innerHTML = "";
    });