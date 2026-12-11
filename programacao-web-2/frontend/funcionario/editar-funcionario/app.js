const API = 'http://localhost:3000';

const form = document.getElementById('funcionario-form');
const saveStatus = document.getElementById('save-status');
const saveButton = document.querySelector('[form="funcionario-form"][type="submit"]');

const parametros = new URLSearchParams(window.location.search);

const idFuncionario =
    parametros.get('id') ||
    parametros.get('id_funcionario');

const cpfInput = document.getElementById('cpf');
const cpfError = document.getElementById('cpf-error');

// =====================================================
// FUNÇÕES AUXILIARES
// =====================================================

const digits = (valor) => String(valor || '').replace(/\D/g, '');

function formatarCPF(valor = '') {
    const d = digits(valor);

    if (d.length !== 11) return valor;

    return d.replace(
        /(\d{3})(\d{3})(\d{3})(\d{2})/,
        '$1.$2.$3-$4'
    );
}

function formatarTelefone(valor = '') {
    const d = digits(valor);

    if (d.length === 11) {
        return d.replace(
            /(\d{2})(\d{5})(\d{4})/,
            '($1) $2-$3'
        );
    }

    if (d.length === 10) {
        return d.replace(
            /(\d{2})(\d{4})(\d{4})/,
            '($1) $2-$3'
        );
    }

    return valor;
}

// =====================================================
// MÁSCARAS
// =====================================================

cpfInput.addEventListener('input', () => {
    const d = digits(cpfInput.value).slice(0, 11);

    let valor = d;

    if (d.length > 9) {
        valor = d.replace(
            /(\d{3})(\d{3})(\d{3})(\d{1,2})/,
            '$1.$2.$3-$4'
        );
    } else if (d.length > 6) {
        valor = d.replace(
            /(\d{3})(\d{3})(\d{1,3})/,
            '$1.$2.$3'
        );
    } else if (d.length > 3) {
        valor = d.replace(
            /(\d{3})(\d{1,3})/,
            '$1.$2'
        );
    }

    cpfInput.value = valor;
    cpfError.textContent = '';
    cpfInput.setCustomValidity('');
});

const telefoneInput = document.getElementById('phone');

telefoneInput.addEventListener('input', () => {
    let d = digits(telefoneInput.value).slice(0, 11);

    if (d.length > 2) {
        d = d.replace(/^(\d{2})(\d)/, '($1) $2');
    }

    if (digits(d).length === 11) {
        d = d.replace(/(\d{5})(\d{4})$/, '$1-$2');
    } else if (digits(d).length === 10) {
        d = d.replace(/(\d{4})(\d{4})$/, '$1-$2');
    }

    telefoneInput.value = d;
});

// =====================================================
// PREENCHIMENTO DOS CAMPOS
// =====================================================

function definirValor(id, valor) {
    document.getElementById(id).value = valor ?? '';
}

function preencherFormulario(funcionario) {

    definirValor('name', funcionario.nome);

    definirValor(
        'cpf',
        funcionario.cpf ? formatarCPF(funcionario.cpf) : ''
    );

    definirValor(
        'salario',
        funcionario.salario !== null &&
        funcionario.salario !== undefined
            ? Number(funcionario.salario).toFixed(2)
            : ''
    );

    definirValor('funcao', funcionario.funcao);

    definirValor('email', funcionario.email);

    definirValor(
        'phone',
        funcionario.telefone
            ? formatarTelefone(funcionario.telefone)
            : ''
    );
}

// =====================================================
// BLOQUEIO DO FORMULÁRIO
// =====================================================

function bloquearFormulario(mensagem) {

    saveStatus.textContent = mensagem;

    saveButton.disabled = true;

    form.querySelectorAll('input, select, button').forEach(campo => {
        campo.disabled = true;
    });
}

// =====================================================
// CARREGAMENTO DOS DADOS DO FUNCIONÁRIO
// =====================================================

async function carregarFuncionario() {

    if (!idFuncionario || !/^\d+$/.test(idFuncionario)) {

        bloquearFormulario(
            'Funcionário não informado. Volte à listagem e escolha um funcionário.'
        );

        return;
    }

    saveButton.disabled = true;

    form.querySelectorAll('input').forEach(campo => {
        campo.disabled = true;
    });

    saveStatus.textContent = 'Carregando dados do funcionário...';

    try {

        const resposta = await fetch(
            `${API}/funcionario/${encodeURIComponent(idFuncionario)}`
        );

        const funcionario = await resposta.json().catch(() => ({}));

        if (!resposta.ok) {
            throw new Error(
                funcionario.erro ||
                funcionario.mensagem ||
                'Erro ao carregar funcionário.'
            );
        }

        preencherFormulario(funcionario);

        saveStatus.textContent = '';

    } catch (error) {

        console.error('Erro na requisição:', error);

        bloquearFormulario(
            error.message === 'Failed to fetch'
                ? 'Não foi possível conectar com o servidor.'
                : error.message
        );

        return;

    }

    form.querySelectorAll('input').forEach(campo => {
        campo.disabled = false;
    });

    saveButton.disabled = false;
}

carregarFuncionario();

// =====================================================
// ENVIO DO FORMULÁRIO
// =====================================================

form.addEventListener('submit', async (event) => {

    event.preventDefault();

    const salario = Number(
        form.elements.salario.value.replace(',', '.')
    );

    const validacoes = [
        {
            campo: form.elements.name,
            valido: form.elements.name.value.trim().length >= 3,
            mensagem: 'Informe o nome completo.'
        },
        {
            campo: cpfInput,
            valido: digits(cpfInput.value).length === 11,
            mensagem: 'Informe um CPF com 11 dígitos.'
        },
        {
            campo: form.elements.salario,
            valido: form.elements.salario.value !== '' &&
                    Number.isFinite(salario) &&
                    salario >= 0,
            mensagem: 'Informe um salário válido.'
        },
        {
            campo: form.elements.email,
            valido: form.elements.email.value.trim() !== '',
            mensagem: 'Informe o e-mail.'
        },
        {
            campo: telefoneInput,
            valido: [10, 11].includes(digits(telefoneInput.value).length),
            mensagem: 'Informe um telefone com DDD.'
        }
    ];

    for (const item of validacoes) {

        item.campo.setCustomValidity(
            item.valido ? '' : item.mensagem
        );

        if (item.campo === cpfInput) {
            cpfError.textContent = item.valido
                ? ''
                : item.mensagem;
        }
    }

    if (!form.checkValidity()) {
        form.reportValidity();
        return;
    }

    saveButton.disabled = true;

    saveStatus.textContent = 'Salvando alterações...';

    const dadosFuncionario = {

        nome: form.elements.name.value.trim(),

        cpf: digits(cpfInput.value),

        salario: salario,

        funcao: form.elements.funcao.value.trim() || null,

        email: form.elements.email.value.trim(),

        telefone: digits(telefoneInput.value)

    };

    try {

        const resposta = await fetch(
            `${API}/funcionario/${encodeURIComponent(idFuncionario)}`,
            {
                method: 'PUT',

                headers: {
                    'Content-Type': 'application/json'
                },

                body: JSON.stringify(dadosFuncionario)
            }
        );

        const resultado = await resposta.json().catch(() => ({}));

        if (!resposta.ok) {

            throw new Error(
                resultado.erro ||
                resultado.mensagem ||
                'Erro ao salvar as alterações do funcionário.'
            );

        }

        saveStatus.textContent =
            'Funcionário atualizado com sucesso!';

    } catch (error) {

        console.error('Erro na requisição:', error);

        saveStatus.textContent =
            error.message === 'Failed to fetch'
                ? 'Não foi possível conectar com o servidor.'
                : error.message;

    } finally {

        saveButton.disabled = false;

    }

});