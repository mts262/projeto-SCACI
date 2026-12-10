const form = document.getElementById('property-form');
const saveStatus = document.getElementById('save-status');
const saveButton = form.querySelector('[type="submit"]');
let imovelCarregado = false;
saveButton.disabled = true;

// Helper para manter apenas dígitos
const digits = (str) => (str || '').replace(/\D/g, '');

const API = 'http://localhost:3000';

// A pesquisa usa id_imovel; a listagem usa id. Mantém compatibilidade com ambas.
function obterIdImovel() {
  const params = new URLSearchParams(window.location.search);
  return params.get('id_imovel') || params.get('id') || sessionStorage.getItem('editarImovelId') || '';
}

const imovelId = obterIdImovel();

// =====================================================
// UF (preenche o select)
// =====================================================
const states = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const stateSelect = form.elements.state;
for (const state of states) stateSelect.add(new Option(state, state));

// =====================================================
// COMBOBOX DE PROPRIETÁRIO
// =====================================================
const ownerInput = document.getElementById('owner');
const ownerIdInput = document.getElementById('ownerId');
const ownerList = document.getElementById('owner-list');
const ownerError = document.getElementById('owner-error');

const ROTA_PROPRIETARIOS = `${API}/clientes`;

let todosProprietarios = [];

function escaparHtml(valor = '') {
  return String(valor)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatarCpf(valor = '') {
  const d = digits(valor);
  return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : valor;
}

const normalizar = (s = '') =>
  String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function filtrarProprietarios(termo) {
  const texto = normalizar(termo);
  const numeros = digits(termo);

  return todosProprietarios
    .filter((c) => {
      const nome = normalizar(c.nome);
      const doc = digits(c.cpf_cnpj);
      return nome.includes(texto) || (numeros !== '' && doc.includes(numeros));
    })
    .slice(0, 8);
}

async function carregarProprietarios() {
  try {
    const resposta = await fetch(ROTA_PROPRIETARIOS);
    if (!resposta.ok) throw new Error('Falha ao buscar proprietários');
    todosProprietarios = await resposta.json();
    sincronizarNomeProprietario();
  } catch (error) {
    console.error(error);
    ownerError.textContent = 'Não foi possível carregar os proprietários.';
  }
}

function sincronizarNomeProprietario() {
  if (!ownerIdInput.value || ownerInput.value || !todosProprietarios.length) return;
  const encontrado = todosProprietarios.find(
    (c) => String(c.id_cliente) === String(ownerIdInput.value)
  );
  if (encontrado) {
    ownerInput.value = encontrado.nome || '';
    ownerInput.setCustomValidity('');
    ownerError.textContent = '';
  }
}

function fecharLista() {
  ownerList.hidden = true;
  ownerInput.setAttribute('aria-expanded', 'false');
}

function mostrarLista(pessoas) {
  ownerList.innerHTML = pessoas.length
    ? pessoas.map(c => `
        <li role="option" data-id="${c.id_cliente}" data-nome="${escaparHtml(c.nome)}">
          ${escaparHtml(c.nome)} <small>${escaparHtml(formatarCpf(c.cpf_cnpj))}</small>
        </li>`).join('')
    : '<li class="empty">Nenhum proprietário encontrado</li>';

  ownerList.hidden = false;
  ownerInput.setAttribute('aria-expanded', 'true');
}

ownerInput.addEventListener('input', () => {
  ownerIdInput.value = '';
  ownerError.textContent = '';
  ownerInput.setCustomValidity(
    ownerInput.value ? 'Selecione um proprietário da lista' : ''
  );

  const termo = ownerInput.value.trim();
  if (termo.length < 2) {
    fecharLista();
    return;
  }

  mostrarLista(filtrarProprietarios(termo));
});

ownerList.addEventListener('click', (event) => {
  const item = event.target.closest('li[data-id]');
  if (!item) return;

  ownerInput.value = item.dataset.nome;
  ownerIdInput.value = item.dataset.id;
  ownerInput.setCustomValidity('');
  ownerError.textContent = '';
  fecharLista();
});

document.addEventListener('click', (event) => {
  if (!event.target.closest('.combobox')) fecharLista();
});
ownerInput.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') fecharLista();
});

function validarProprietario() {
  if (!ownerIdInput.value) {
    ownerInput.setCustomValidity('Selecione um proprietário da lista');
    ownerError.textContent = ownerInput.value
      ? 'Selecione um proprietário da lista.'
      : '';
  } else {
    ownerInput.setCustomValidity('');
    ownerError.textContent = '';
  }
}

// =====================================================
// MÁSCARA E VALIDAÇÃO DE DINHEIRO
// =====================================================
const formatarDinheiro = (n) =>
  n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function dinheiroParaNumero(texto) {
  const centavos = digits(texto);
  return centavos ? Number(centavos) / 100 : 0;
}

function preencherDinheiro(input, valor) {
  if (valor === null || valor === undefined || valor === '') {
    input.value = '';
    return;
  }
  const num = typeof valor === 'number' ? valor : Number(String(valor).replace(',', '.'));
  input.value = Number.isFinite(num) ? formatarDinheiro(num) : '';
}

const CAMPOS_DINHEIRO = {
  saleValue:       { max: 99999999.99, rotulo: 'Valor de venda' },
  minSaleValue:    { max: 99999999.99, rotulo: 'Valor mínimo de venda' },
  appraisalValue:  { max: 99999999.99, rotulo: 'Cotação' },
  valorIptuAnual:  { max: 9999.99, rotulo: 'IPTU anual', permiteZero: true },
  valorCondominio: { max: 9999.99, rotulo: 'Condomínio', permiteZero: true }
};

const saleValueInput = document.getElementById('saleValue');
const minSaleValueInput = document.getElementById('minSaleValue');

function validarDinheiro(id) {
  const input = document.getElementById(id);
  const erro = document.getElementById(`${id}-error`);
  const { max, rotulo, permiteZero } = CAMPOS_DINHEIRO[id];
  const numero = dinheiroParaNumero(input.value);
  let mensagem = '';

  if (digits(input.value) === '') {
    mensagem = '';
  } else if (numero < 0 || (numero === 0 && !permiteZero)) {
    mensagem = 'Informe um valor maior que zero.';
  } else if (numero > max) {
    mensagem = `${rotulo} máximo: R$ ${formatarDinheiro(max)}`;
  } else if (id === 'minSaleValue') {
    const venda = dinheiroParaNumero(saleValueInput.value);
    if (venda > 0 && numero > venda) {
      mensagem = 'O valor mínimo não pode ser maior que o valor de venda.';
    }
  }

  erro.textContent = mensagem;
  input.setCustomValidity(mensagem);
}

Object.keys(CAMPOS_DINHEIRO).forEach((id) => {
  const input = document.getElementById(id);

  input.addEventListener('input', () => {
    const centavos = digits(input.value).slice(0, 12);
    input.value = centavos ? formatarDinheiro(Number(centavos) / 100) : '';
    validarDinheiro(id);

    if (id === 'saleValue' && minSaleValueInput.value) validarDinheiro('minSaleValue');
  });
});

// =====================================================
// ÁREA TOTAL (m²): números com até 2 casas decimais
// =====================================================
const totalAreaInput = document.getElementById('totalArea');
const totalAreaError = document.getElementById('totalArea-error');
const AREA_MAX = 9999999.99;

function areaParaNumero(texto) {
  return Number(String(texto).replace(/\./g, '').replace(',', '.')) || 0;
}

function preencherArea(valor) {
  if (valor === null || valor === undefined || valor === '') {
    totalAreaInput.value = '';
    return;
  }
  const num = typeof valor === 'number' ? valor : Number(String(valor).replace(',', '.'));
  totalAreaInput.value = Number.isFinite(num)
    ? num.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    : '';
}

function validarArea() {
  const texto = totalAreaInput.value.trim();
  const numero = areaParaNumero(texto);
  let mensagem = '';

  if (texto === '') {
    mensagem = '';
  } else if (numero <= 0) {
    mensagem = 'Informe uma área maior que zero.';
  } else if (numero > AREA_MAX) {
    mensagem = 'Área máxima: 9.999.999,99 m²';
  }

  totalAreaError.textContent = mensagem;
  totalAreaInput.setCustomValidity(mensagem);
}

totalAreaInput.addEventListener('input', () => {
  let valor = totalAreaInput.value.replace(/[^\d,]/g, '');
  const [inteiro, ...resto] = valor.split(',');
  valor = resto.length
    ? `${inteiro.slice(0, 7)},${resto.join('').slice(0, 2)}`
    : inteiro.slice(0, 7);

  totalAreaInput.value = valor;
  validarArea();
});

totalAreaInput.addEventListener('blur', validarArea);

// =====================================================
// CAMPOS DE DATA
// =====================================================
function hojeISO() {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function normalizarDataISO(valor) {
  if (!valor) return '';
  const match = String(valor).match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function configurarData({ id, errorId, regra }) {
  const input = document.getElementById(id);
  const erro = document.getElementById(errorId);

  function definirValor(valor) {
    const iso = normalizarDataISO(valor);
    if (iso) {
      input.type = 'date';
      input.value = iso;
    } else {
      input.value = '';
      input.type = 'text';
    }
    validar(false);
  }

  function calcularErro() {
    const valor = input.value;
    if (!valor || input.type !== 'date') return '';

    const ano = Number(valor.split('-')[0]);
    if (ano < 1000) return 'Informe o ano com 4 dígitos.';
    if (regra === 'futura' && valor < hojeISO()) return 'A data não pode ser passada.';
    if (regra === 'passada' && valor > hojeISO()) return 'A data não pode ser futura.';
    return '';
  }

  function validar(mostrar = true) {
    const mensagem = calcularErro();
    input.setCustomValidity(mensagem);
    erro.textContent = mostrar ? mensagem : '';
    return mensagem;
  }

  input.addEventListener('focus', () => {
    if (regra === 'futura') input.min = hojeISO();
    if (regra === 'passada') input.max = hojeISO();
  });

  input.addEventListener('input', () => validar(false));
  input.addEventListener('change', () => validar(false));
  input.addEventListener('blur', () => validar(true));

  return { input, validar, definirValor };
}

const prazoVenda = configurarData({
  id: 'saleDeadline',
  errorId: 'saleDeadline-error',
  regra: 'futura'
});

const disponibilidade = configurarData({
  id: 'availabilityDate',
  errorId: 'availabilityDate-error',
  regra: 'qualquer'
});

const ultimoIptu = configurarData({
  id: 'dataUltimoIptu',
  errorId: 'dataUltimoIptu-error',
  regra: 'passada'
});

const camposData = [prazoVenda, disponibilidade, ultimoIptu];

// =====================================================
// CEP (máscara, validação e preenchimento automático)
// =====================================================
const postalInput = document.getElementById('postalCode');
const postalError = document.getElementById('postal-error');

function formatarCep(valor) {
  return digits(valor).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
}

postalInput.addEventListener('input', () => {
  postalInput.value = formatarCep(postalInput.value);
  if (postalError.textContent) validarCep();
});

function validarCep() {
  const qtd = digits(postalInput.value).length;
  let mensagem = '';

  if (qtd > 0 && qtd < 8) mensagem = 'CEP incompleto: informe os 8 dígitos.';

  postalError.textContent = mensagem;
  postalInput.setCustomValidity(mensagem);
}

postalInput.addEventListener('blur', async () => {
  validarCep();

  const cep = digits(postalInput.value);
  if (cep.length !== 8) return;

  try {
    const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    const data = await res.json();

    if (!data.erro) {
      document.getElementById('street').value = data.logradouro || '';
      document.getElementById('neighborhood').value = data.bairro || '';
      document.getElementById('city').value = data.localidade || '';
      document.getElementById('state').value = data.uf || '';
    }
  } catch (error) {
    console.error('Erro ao buscar CEP:', error);
  }
});

// =====================================================
// UPLOAD DE ARQUIVOS (clique ou arrastar e soltar)
// Na edição, manter o arquivo atual é permitido se não enviar novo
// =====================================================
const TIPOS_ACEITOS = ['application/pdf', 'image/png', 'image/jpeg'];
const TAMANHO_MAX = 5 * 1024 * 1024; // 5 MB

function validarArquivo(file) {
  if (file.size === 0) return 'O arquivo enviado está vazio.';
  if (!TIPOS_ACEITOS.includes(file.type)) return 'Selecione um PDF, PNG ou JPG.';
  if (file.size > TAMANHO_MAX) return 'O arquivo deve ter no máximo 5 MB.';
  return '';
}

function configurarUpload({ inputId, zoneId, nameId, errorId }) {
  const input = document.getElementById(inputId);
  const zone = document.getElementById(zoneId);
  const nome = document.getElementById(nameId);
  const erro = document.getElementById(errorId);
  const textoPadrao = nome.textContent;
  let arquivoAtualNome = '';

  // Na edição, o upload não exige novo arquivo quando já existe um no servidor
  input.required = false;

  function definirArquivoExistente(nomeArquivo) {
    arquivoAtualNome = String(nomeArquivo || '').split('/').pop();
    input.value = '';
    input.required = !arquivoAtualNome;
    input.setCustomValidity('');
    nome.textContent = arquivoAtualNome
      ? `Arquivo atual: ${arquivoAtualNome} (clique ou arraste para substituir)`
      : textoPadrao;
    erro.textContent = '';
  }

  function limpar() {
    input.value = '';
    nome.textContent = arquivoAtualNome
      ? `Arquivo atual: ${arquivoAtualNome} (clique ou arraste para substituir)`
      : textoPadrao;
  }

  function escolher(file) {
    if (!file) {
      limpar();
      return;
    }

    const mensagem = validarArquivo(file);

    if (mensagem) {
      limpar();
      erro.textContent = mensagem;
      return;
    }

    nome.textContent = file.name;
    erro.textContent = '';
  }

  input.addEventListener('change', () => escolher(input.files[0]));

  zone.addEventListener('dragover', (event) => {
    event.preventDefault();
    zone.classList.add('dragover');
  });

  zone.addEventListener('dragleave', (event) => {
    if (!zone.contains(event.relatedTarget)) zone.classList.remove('dragover');
  });

  zone.addEventListener('drop', (event) => {
    event.preventDefault();
    zone.classList.remove('dragover');

    const file = event.dataTransfer.files[0];
    if (!file) return;

    const mensagem = validarArquivo(file);

    if (mensagem) {
      limpar();
      erro.textContent = mensagem;
      return;
    }

    const transferencia = new DataTransfer();
    transferencia.items.add(file);
    input.files = transferencia.files;

    escolher(file);
  });

  return {
    input,
    erro,
    limpar,
    definirArquivoExistente,
    temArquivoExistente: () => Boolean(arquivoAtualNome)
  };
}

const uploadPosse = configurarUpload({
  inputId: 'possessionProof',
  zoneId: 'possession-drop-zone',
  nameId: 'possession-file-name',
  errorId: 'possession-file-error'
});

const uploadMatricula = configurarUpload({
  inputId: 'registryCertificate',
  zoneId: 'registry-drop-zone',
  nameId: 'registry-file-name',
  errorId: 'registry-file-error'
});

['dragover', 'drop'].forEach((tipo) => {
  window.addEventListener(tipo, (event) => event.preventDefault());
});

// =====================================================
// CAMPOS ESPECÍFICOS CONFORME O TIPO DE IMÓVEL
// =====================================================
const propertyType = document.getElementById('propertyType');
const terrenoFields = document.getElementById('terreno-fields');
const casaApeFields = document.getElementById('casa-ape-fields');

function limparGrupo(grupo) {
  grupo.querySelectorAll('input, select').forEach((campo) => {
    campo.value = '';
    campo.required = false;
    campo.setCustomValidity('');
    if (campo.type === 'date') campo.type = 'text';
  });

  grupo.querySelectorAll('.error').forEach((span) => { span.textContent = ''; });
}

function atualizarCamposTipoImovel({ preservarValores = false } = {}) {
  const tipo = propertyType.value;
  const ehTerreno = tipo === 'terreno';
  const ehCasaApe = tipo === 'casa_ape';

  terrenoFields.hidden = !ehTerreno;
  casaApeFields.hidden = !ehCasaApe;

  if (!preservarValores) {
    if (!ehTerreno) limparGrupo(terrenoFields);
    if (!ehCasaApe) limparGrupo(casaApeFields);
  }

  terrenoFields.querySelectorAll('input, select').forEach((campo) => {
    campo.required = ehTerreno;
  });

  casaApeFields.querySelectorAll('input, select').forEach((campo) => {
    campo.required = ehCasaApe && campo.id !== 'valorCondominio';
  });
}

propertyType.addEventListener('change', () => atualizarCamposTipoImovel());
atualizarCamposTipoImovel();

// =====================================================
// CARREGAR DADOS DO IMÓVEL PARA EDIÇÃO
// =====================================================
async function carregarImovel() {
  if (!/^\d+$/.test(imovelId) || Number(imovelId) < 1 || Number(imovelId) > 4294967295) {
    saveStatus.textContent = 'Informe um ID de imóvel válido para edição.';
    return;
  }

  saveStatus.textContent = 'Carregando dados do imóvel...';

  try {
    const resposta = await fetch(`${API}/imovel/${encodeURIComponent(imovelId)}`);
    const resultado = await resposta.json();
    if (!resposta.ok) throw new Error(resultado.erro || 'Não foi possível carregar os dados do imóvel.');

    const imovel = resultado.imovel ?? resultado;

    // Proprietário
    const idProp = imovel.id_proprietario ?? imovel.proprietario?.id_cliente ?? '';
    const nomeProp = imovel.nome_proprietario ?? imovel.proprietario?.cliente?.nome ?? '';
    ownerIdInput.value = idProp ? String(idProp) : '';
    ownerInput.value = nomeProp;
    ownerInput.setCustomValidity('');
    ownerError.textContent = '';
    sincronizarNomeProprietario();

    // Dados gerais e endereço
    form.elements.propertyType.value = imovel.tipo_imovel || '';
    atualizarCamposTipoImovel({ preservarValores: true });

    prazoVenda.definirValor(imovel.prazo_venda);
    disponibilidade.definirValor(imovel.data_disponibilidade);

    form.elements.ownerNotes.value = imovel.observacao_proprietario || '';
    form.elements.registrationNumber.value = imovel.matricula_imovel || '';
    form.elements.iptuNumber.value = imovel.inscricao_iptu || '';
    form.elements.legalStatus.value = imovel.situacao_legal || '';
    form.elements.propertyDescription.value = imovel.descricao_imovel || '';
    preencherArea(imovel.area_total);

    preencherDinheiro(saleValueInput, imovel.valor_venda);
    preencherDinheiro(minSaleValueInput, imovel.valor_minimo_venda);
    preencherDinheiro(document.getElementById('appraisalValue'), imovel.cotacao_imovel);
    form.elements.notes.value = imovel.observacao || '';

    form.elements.postalCode.value = formatarCep(imovel.cep || '');
    form.elements.street.value = imovel.logradouro || '';
    form.elements.number.value = imovel.numero || '';
    form.elements.complement.value = imovel.complemento || '';
    form.elements.neighborhood.value = imovel.bairro || '';
    form.elements.city.value = imovel.cidade || '';
    form.elements.state.value = imovel.uf || '';

    // Campos específicos por tipo de imóvel
    if (imovel.tipo_imovel === 'terreno') {
      form.elements.zona.value = imovel.terreno?.zona || '';
      form.elements.tipoTerreno.value = imovel.terreno?.tipo_terreno || '';
    } else if (imovel.tipo_imovel === 'casa_ape') {
      preencherDinheiro(document.getElementById('valorIptuAnual'), imovel.casa_ape?.valor_iptu_anual);
      ultimoIptu.definirValor(imovel.casa_ape?.data_ultimo_iptu);
      preencherDinheiro(document.getElementById('valorCondominio'), imovel.casa_ape?.valor_condominio);
    }

    // Documentos já cadastrados
    uploadPosse.definirArquivoExistente(
      imovel.url_comprovante_posse || ''
    );
    uploadMatricula.definirArquivoExistente(
      imovel.url_certidao_matricula || ''
    );

    imovelCarregado = true;
    saveButton.disabled = false;
    saveStatus.textContent = '';
  } catch (error) {
    console.error('Erro ao carregar imóvel:', error);
    saveStatus.textContent = error.message;
  }
}

carregarProprietarios();
carregarImovel();

// =====================================================
// ENVIO DO FORMULÁRIO (EDIÇÃO)
// =====================================================
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!imovelCarregado || saveButton.disabled) return;

  validarProprietario();
  Object.keys(CAMPOS_DINHEIRO).forEach((id) => validarDinheiro(id));
  validarArea();
  camposData.forEach((campo) => campo.validar());
  validarCep();

  if (!uploadPosse.input.files[0] && !uploadPosse.temArquivoExistente()) {
    uploadPosse.erro.textContent = 'Anexe o comprovante de posse.';
    uploadPosse.input.setCustomValidity('Anexe o comprovante de posse.');
  } else {
    uploadPosse.input.setCustomValidity('');
  }
  if (!uploadMatricula.input.files[0] && !uploadMatricula.temArquivoExistente()) {
    uploadMatricula.erro.textContent = 'Anexe a certidão de matrícula.';
    uploadMatricula.input.setCustomValidity('Anexe a certidão de matrícula.');
  } else {
    uploadMatricula.input.setCustomValidity('');
  }

  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }

  if (!imovelId) {
    saveStatus.textContent = 'ID do imóvel não encontrado para salvar alterações.';
    return;
  }

  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  saveStatus.textContent = 'Salvando alterações...';

  try {
    const dadosImovel = {
      tipo_imovel: form.elements.propertyType.value,
      matricula_imovel: form.elements.registrationNumber.value.trim(),
      inscricao_iptu: form.elements.iptuNumber.value.trim(),
      situacao_legal: form.elements.legalStatus.value.trim(),
      descricao_imovel: form.elements.propertyDescription.value.trim() || null,
      area_total: areaParaNumero(form.elements.totalArea.value) || null,
      data_disponibilidade: form.elements.availabilityDate.value.trim() || null,
      valor_venda: dinheiroParaNumero(form.elements.saleValue.value),
      valor_minimo_venda: dinheiroParaNumero(form.elements.minSaleValue.value) || null,
      cotacao_imovel: dinheiroParaNumero(form.elements.appraisalValue.value) || null,
      observacao: form.elements.notes.value.trim() || null,
      cep: digits(form.elements.postalCode.value),
      logradouro: form.elements.street.value.trim(),
      numero: form.elements.number.value.trim(),
      complemento: form.elements.complement.value.trim() || null,
      bairro: form.elements.neighborhood.value.trim(),
      cidade: form.elements.city.value.trim(),
      uf: form.elements.state.value
    };

    const formData = new FormData();

    for (const [campo, valor] of Object.entries(dadosImovel)) {
      formData.append(campo, valor ?? '');
    }

    formData.append('id_proprietario', ownerIdInput.value);
    formData.append('prazo_venda', form.elements.saleDeadline.value || '');
    formData.append('observacao_proprietario', form.elements.ownerNotes.value.trim());

    if (propertyType.value === 'terreno') {
      formData.append('zona', form.elements.zona.value);
      formData.append('tipo_terreno', form.elements.tipoTerreno.value);
    } else if (propertyType.value === 'casa_ape') {
      formData.append(
        'valor_iptu_anual',
        dinheiroParaNumero(form.elements.valorIptuAnual.value)
      );
      formData.append('data_ultimo_iptu', form.elements.dataUltimoIptu.value);
      formData.append(
        'valor_condominio',
        digits(form.elements.valorCondominio.value)
          ? dinheiroParaNumero(form.elements.valorCondominio.value)
          : ''
      );
    }

    if (uploadPosse.input.files[0]) {
      formData.append('comprovante_posse', uploadPosse.input.files[0]);
    }
    if (uploadMatricula.input.files[0]) {
      formData.append('certidao_matricula', uploadMatricula.input.files[0]);
    }

    const resposta = await fetch(`${API}/imovel/${encodeURIComponent(imovelId)}`, {
      method: 'PUT',
      body: formData
    });

    const resultado = await resposta.json().catch(() => ({}));

    if (!resposta.ok) {
      throw new Error(
        resultado.erro ||
        resultado.detalhes ||
        'Erro ao atualizar imóvel.'
      );
    }

    const imovelAtualizado = resultado.imovel;
    uploadPosse.definirArquivoExistente(imovelAtualizado.url_comprovante_posse);
    uploadMatricula.definirArquivoExistente(imovelAtualizado.url_certidao_matricula);
    saveStatus.textContent = 'Alterações salvas com sucesso!';
  } catch (error) {
    console.error('Erro na requisição:', error);
    saveStatus.textContent = error.message;
  } finally {
    button.disabled = !imovelCarregado;
  }
});
