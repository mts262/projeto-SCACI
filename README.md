# S.C.A.C.I. — Sistema de Controle e Auxílio para Corretor Independente

Projeto acadêmico desenvolvido no curso de **Bacharelado em Sistemas de Informação do IFBA — Campus Vitória da Conquista-BA**.

O **S.C.A.C.I.** é um sistema voltado ao gerenciamento das atividades de um corretor de imóveis independente, centralizando e organizando informações sobre **clientes, compradores, imóveis, vendas, visitas, corretores e funcionários**.

O projeto teve início no **4º semestre**, desenvolvido nas disciplinas de **Banco de Dados I** e **Análise e Modelagem de Sistemas**, e foi concluído no **5º semestre**, nas disciplinas de **Banco de Dados II**, **Processos de Desenvolvimento de Software** e **Programação Web II**.

## Status

**Concluído (fase acadêmica).** Foram desenvolvidos 5 dos 7 módulos planejados, ao longo de duas sprints no 5º semestre. Cada módulo concluído possui as operações de cadastrar, pesquisar, editar e excluir.

| Módulo | Situação |
|---|---|
| Clientes | Concluído |
| Compradores | Concluído |
| Imóveis | Concluído |
| Corretores | Concluído |
| Funcionários | Concluído |
| Vendas | Não implementado |
| Agenda de Visita | Não implementado |

## Disciplinas

### 4º semestre

* Análise e Modelagem de Sistemas
* Banco de Dados I

### 5º semestre

* Banco de Dados II
* Processos de Desenvolvimento de Software
* Programação Web II

## Estrutura do projeto

* `analise-modelagem/` — documentos, diagramas UML e protótipos da disciplina de Análise e Modelagem de Sistemas.
* `banco-dados/` — modelos, documentação e scripts do banco de dados.
  * `bd-relacional/scripts-sql/` — `script-create.sql` (criação do banco e das tabelas) e `script-insert.sql` (dados de exemplo).
* `processos-desenvolvimento-software/` — materiais e atividades da disciplina de Processos de Desenvolvimento de Software.
* `programacao-web-ii/` — aplicação web do projeto.
  * `backend/` — API em Node.js (Express + Prisma). A pasta `uploads/` guarda os documentos enviados pelas telas.
  * `frontend/` — telas em HTML, CSS e JavaScript, com tema e navegação compartilhados na pasta `shared/`.

## Tecnologias

* **Back-end:** Node.js, Express, Prisma ORM, Multer
* **Banco de dados:** MySQL
* **Front-end:** HTML, CSS e JavaScript puro (sem framework)

## Como executar

### Pré-requisitos

* [Node.js](https://nodejs.org/) 24 (desenvolvido com a versão 24.19.0) e npm
* [MySQL](https://www.mysql.com/) instalado e em execução

### 1. Criar o banco de dados

Os scripts estão em `banco-dados/bd-relacional/scripts-sql/`. Execute, **nesta ordem**, no seu cliente MySQL (MySQL Workbench, DBeaver, terminal etc.):

1. [`script-create.sql`](banco-dados/bd-relacional/scripts-sql/script-create.sql) — cria o banco `scaci` e as tabelas;
2. [`script-insert.sql`](banco-dados/bd-relacional/scripts-sql/script-insert.sql) — popula o banco com dados de exemplo.

### 2. Configurar o back-end

Abra o terminal na pasta `programacao-web-ii/backend` e instale as dependências:

```bash
npm install
```

Crie um arquivo chamado `.env` nessa mesma pasta, com a URL de conexão do banco:

```env
DATABASE_URL="mysql://root:SUA_SENHA@localhost:3306/scaci"
```

Substitua `root` e `SUA_SENHA` pelo usuário e pela senha do seu MySQL. Esse arquivo contém credenciais e não é enviado ao repositório (já está no `.gitignore`).

Gere o cliente do Prisma:

```bash
npx prisma generate
```

### 3. Iniciar o servidor

Ainda na pasta `backend`:

```bash
npm run dev
```

A API ficará disponível em `http://localhost:3000`.

### 4. Abrir o sistema

Com o servidor rodando, acesse **http://localhost:3000** no navegador. A tela inicial do sistema abre direto, e o back-end serve também as demais telas.

## Limitações conhecidas

* Os módulos **Vendas** e **Agenda de Visita** não foram implementados. Seus itens no menu lateral exibem o aviso de que a seção ainda não está disponível.
* Não há autenticação de usuários.
* O front-end consome a API em `http://localhost:3000` (endereço fixo no código).
* Os arquivos enviados (comprovantes e certidões) ficam salvos em `backend/uploads/`, servida pelo back-end em `/uploads`. Eles não são enviados ao repositório, que mantém apenas as subpastas vazias (`.gitkeep`).

## Equipe

* Davi Oliveira Ferreira Santos
* Dimitri Pereira da Silva
* Ian Lima Vieira
* Matheus Pereira Rodrigues
* Pedro Lucas Dos Santos Xavier
