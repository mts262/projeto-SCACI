const API = 'http://localhost:3000';

const form = document.querySelector('#corretor-form');

if (!form) {
  throw new Error(
    'Formulário #corretor-form não encontrado. Confira o id do <form> no HTML ' +
    'e se o <script> está com "defer" (ou no fim do <body>).'
  );
}

const saveStatus = document.querySelector('#save-status');
const documentError = document.querySelector('#document-error');
const postalError = document.querySelector('#postal-error');

const digits = value => String(value ?? '').replace(/\D/g, '');

function mostrarStatus(mensagem) {
  if (saveStatus) saveStatus.textContent = mensagem;
}

function limparErros() {
  mostrarStatus('');
  if (documentError) documentError.textContent = '';
  if (postalError) postalError.textContent = '';
}

// =====================================================
// IDENTIFICAÇÃO DO CORRETOR
// =====================================================

const params = new URLSearchParams(window.location.search);
const corretorId = params.get('id') || params.get('id_corretor') || '';

console.log('ID do corretor identificado:', corretorId);

// =====================================================
// UF
// =====================================================

const states = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

const stateSelect = form.elements.state;

if (stateSelect) {
  for (const state of states) {
    stateSelect.add(new Option(state, state));
  }
} else {
  console.warn('Campo "state" (UF) não existe no HTML: confira name="state" no <select>.');
}

// =====================================================
// DATA DE NASCIMENTO: não aceita data futura
// =====================================================

const birthDateInput = form.elements.birthDate;

if (birthDateInput) {
  const hoje = new Date();

  birthDateInput.max = [
    hoje.getFullYear(),
    String(hoje.getMonth() + 1).padStart(2, '0'),
    String(hoje.getDate()).padStart(2, '0')
  ].join('-');
}

// =====================================================
// MÁSCARAS
// =====================================================

function formatDocument(value) {
  const digitsOnly = digits(value).slice(0, 14);

  if (digitsOnly.length <= 11) {
    return digitsOnly
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/(\.\d{3})(\d)/, '$1-$2');
  }

  return digitsOnly
    .replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})$/, '$1.$2.$3/$4-$5');
}

function formatPostalCode(value) {
  return digits(value).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
}

function formatPhone(value) {
  return digits(value)
    .slice(0, 11)
    .replace(/^(\d{2})(\d)/, '$1 $2')
    .replace(/(\d{4,5})(\d{4})$/, '$1-$2');
}

function aplicarMascara(nomeCampo, formatador) {
  const campo = form.elements[nomeCampo];

  if (!campo) return;

  campo.addEventListener('input', event => {
    event.target.value = formatador(event.target.value);
  });
}

aplicarMascara('document', formatDocument);
aplicarMascara('postalCode', formatPostalCode);
aplicarMascara('phone', formatPhone);

form.addEventListener('input', limparErros);

// =====================================================
// PREENCHIMENTO DO FORMULÁRIO
// =====================================================

// Preenche um campo pelo atributo name. Se o campo não existir no HTML
// (ou o select não tiver a opção), avisa no console qual é o problema.
function definirCampo(nome, valor) {
  const campo = form.elements[nome];

  if (!campo) {
    console.warn(`Campo "${nome}" não existe no HTML: confira o atributo name="${nome}".`);
    return;
  }

  campo.value = valor ?? '';

  if (campo.tagName === 'SELECT' && valor && campo.value !== String(valor)) {
    console.warn(`O select "${nome}" não tem nenhuma opção com value="${valor}".`);
  }
}

// A API devolve data como "AAAA-MM-DDT00:00:00.000Z"; o input date só aceita "AAAA-MM-DD".
function definirData(nome, valor) {
  const campo = form.elements[nome];

  if (!campo) {
    console.warn(`Campo "${nome}" não existe no HTML: confira o atributo name="${nome}".`);
    return;
  }

  const iso = String(valor ?? '').slice(0, 10);

  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    campo.type = 'date';
    campo.value = iso;
  } else {
    campo.value = '';
  }
}

// Aceita { corretor: {...} } ou o objeto direto, e traz para o nível principal
// os campos que vierem dentro de objetos aninhados (ex.: endereco, cliente).
function achatarCorretor(resposta) {
  const base = resposta?.corretor ?? resposta ?? {};
  const plano = { ...base };

  for (const valor of Object.values(base)) {
    if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
      for (const [chave, conteudo] of Object.entries(valor)) {
        if (!(chave in plano)) plano[chave] = conteudo;
      }
    }
  }

  return plano;
}

function preencherCorretor(dados) {
  definirCampo('type', dados.tipo ?? dados.tipo_corretor);
  definirCampo('creci', dados.creci_corretor ?? dados.creci);
  definirCampo('name', dados.nome);
  definirCampo('document', formatDocument(dados.cpf_cnpj));
  definirData('birthDate', dados.data_nascimento);
  definirCampo('phone', formatPhone(dados.telefone));
  definirCampo('email', dados.email);
  definirCampo('postalCode', formatPostalCode(dados.cep));
  definirCampo('street', dados.logradouro);
  definirCampo('number', dados.numero);
  definirCampo('complement', dados.complemento);
  definirCampo('neighborhood', dados.bairro);
  definirCampo('city', dados.cidade);
  definirCampo('state', String(dados.uf ?? '').toUpperCase());
}

function bloquearFormulario(mensagem) {
  mostrarStatus(mensagem);

  form.querySelectorAll('input, select, button').forEach(campo => {
    campo.disabled = true;
  });
}

// =====================================================
// CARREGAMENTO DO CORRETOR
// =====================================================

async function carregarCorretor() {
  if (!/^\d+$/.test(corretorId)) {
    bloquearFormulario('Corretor não informado. Volte à listagem e escolha um corretor.');
    return;
  }

  try {
    const url = `${API}/corretor/${encodeURIComponent(corretorId)}`;

    console.log('Buscando corretor em:', url);

    const resposta = await fetch(url);
    const corpo = await resposta.json().catch(() => ({}));

    if (!resposta.ok) {
      throw new Error(corpo.erro || corpo.mensagem || `Erro ao carregar corretor. Status HTTP: ${resposta.status}`);
    }

    console.log('Dados recebidos do corretor:', corpo);

    preencherCorretor(achatarCorretor(corpo));

  } catch (error) {
    console.error('Erro ao carregar corretor:', error);

    bloquearFormulario(
      error.message === 'Failed to fetch'
        ? 'Não foi possível conectar com o servidor.'
        : error.message
    );
  }
}

carregarCorretor();

// =====================================================
// SALVAR ALTERAÇÕES
// =====================================================

form.addEventListener('submit', async event => {
  event.preventDefault();

  const checks = [
    ['type', form.elements.type?.value !== '', 'Selecione o tipo do corretor.'],
    ['creci', (form.elements.creci?.value ?? '').trim().length >= 3, 'Informe o CRECI.'],
    ['name', (form.elements.name?.value ?? '').trim().length >= 3, 'Informe o nome completo.'],
    ['document', [11, 14].includes(digits(form.elements.document?.value).length), 'Informe 11 dígitos para CPF ou 14 para CNPJ.', documentError],
    ['phone', [10, 11].includes(digits(form.elements.phone?.value).length), 'Informe o telefone com DDD.'],
    ['email', (form.elements.email?.value ?? '').trim() !== '', 'Informe o e-mail.']
  ];

  for (const [key, valid, message, errorElement] of checks) {
    if (!form.elements[key]) continue;

    form.elements[key].setCustomValidity(valid ? '' : message);

    if (errorElement) {
      errorElement.textContent = valid ? '' : message;
    }
  }

  if (!form.reportValidity()) {
    return;
  }

  if (!/^\d+$/.test(corretorId)) {
    mostrarStatus('ID do corretor não encontrado para salvar alterações.');
    return;
  }

  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  mostrarStatus('Salvando alterações...');

  const payload = {
    tipo: form.elements.type.value,
    creci_corretor: form.elements.creci.value.trim(),
    nome: form.elements.name.value.trim(),
    cpf_cnpj: digits(form.elements.document.value),
    data_nascimento: form.elements.birthDate.value,
    telefone: form.elements.phone.value.trim(),
    email: form.elements.email.value.trim(),
    cep: digits(form.elements.postalCode.value),
    logradouro: form.elements.street.value.trim(),
    numero: form.elements.number.value.trim(),
    complemento: form.elements.complement.value.trim() || null,
    bairro: form.elements.neighborhood.value.trim(),
    cidade: form.elements.city.value.trim(),
    uf: form.elements.state.value
  };

  try {
    const resposta = await fetch(`${API}/corretor/${encodeURIComponent(corretorId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const resultado = await resposta.json().catch(() => ({}));

    if (!resposta.ok) {
      throw new Error(resultado.erro || resultado.mensagem || 'Não foi possível salvar o corretor.');
    }

    mostrarStatus('Alterações salvas com sucesso!');

  } catch (error) {
    console.error('Erro ao salvar corretor:', error);

    mostrarStatus(
      error.message === 'Failed to fetch'
        ? 'Não foi possível conectar com o servidor.'
        : error.message
    );

  } finally {
    button.disabled = false;
  }
});