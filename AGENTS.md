# AGENTS.md

Guia normativo para qualquer IA que trabalhe neste repositório.

O Zaturno CRM é um **multiplicador de CRM**: cada empresa tem o seu CRM, com
identidade visual própria, todos servidos pelo mesmo app, no mesmo domínio e no mesmo banco. A
empresa é selecionada pela URL através do seu identificador (`slug`). A constituição do projeto
está em `.specify/memory/constitution.md` e prevalece sobre este guia em caso de conflito.

## 1. Ordem obrigatória de leitura

Antes de implementar, leia nesta ordem:

1. `aicontext/README.md`
2. `aicontext/use-sempre-que-desenvolver.md`
3. `aicontext/use-diretrizes-do-projeto.md` quando houver decisão técnica ou arquitetural envolvida
4. O guia específico da tarefa:
   - Recursos, telas, módulos ou APIs sujeitos a autorização: `aicontext/modules/permissions.md`
   - Módulos de negócio: `aicontext/modules/*.md`
   - UI, tema, componentes e animações: `aicontext/use-para-atualizar-tema-e-componentes-ui.md` +
     `references/smart-desk` (implementação, opcional) — ver seção 3,
     "Referências para construção" e "Experiência do usuário e animações"
   - Tempo real: seção 3, "Tempo real (Pusher)"

## 2. Regras não negociáveis

- Use TypeScript estrito. Evite `any`; não use `@ts-ignore` sem justificativa explícita.
- Mantenha separação de responsabilidades:
  - `src/app`: rotas, páginas, layouts e handlers do Next.js
  - `src/features`: regras e fluxos de negócio
  - `src/lib`: infraestrutura compartilhada (banco, logger, adapters, constantes)
- **Toda leitura e mutação de dados de negócio é filtrada pelo `companyId`** da empresa resolvida
  pelo slug da URL, e o usuário precisa ter acesso a essa empresa.
- Slug inexistente ou usuário sem acesso à empresa resultam na **mesma página 404 genérica**. Nunca
  revele se a empresa existe.
- Vocabulário oficial: "empresa", `companyId`, coleção `companies`. Não use o termo "tenant" nem
  introduza cerimônias de multitenancy (repositório com contexto obrigatório, `$jsonSchema`,
  suítes dedicadas a vazamento) sem emenda à constituição.
- Identidade visual (cores, logo) vem do cadastro da empresa; nunca hardcoded.
- **A experiência do usuário é prioridade.** Toda transição de estado perceptível deve ser
  animada quando adequado, **sempre com Framer Motion** (seção 3, "Experiência do usuário e
  animações").
- Dados compartilhados entre usuários atualizam em **tempo real via Pusher**, com eventos
  disparados só pelo servidor em canais privados (por empresa, ou globais para recursos globais) —
  seção 3, "Tempo real".
- A seção 5 é a stack adotada. Novas bibliotecas podem entrar quando necessárias, mas não
  adicione uma que duplique a função de outra já adotada (animação, toast, ícones, datas,
  drag-and-drop, formulários, gráficos ou tempo real).
- Operações críticas devem preservar auditoria e logging estruturado, sempre com a empresa.
- Mensagens para usuário, erros acionáveis e estados vazios devem estar em pt-BR.
- Nunca execute comandos de build (`pnpm build`, `pnpm run build`, `next build` ou equivalentes)
  sem solicitação explícita do usuário. Valide normalmente com TypeScript, ESLint e Vitest
  restrito aos testes afetados.
- **Nunca rode a suíte completa de testes** (`pnpm test`, `vitest run` sem filtro ou
  equivalentes) sem solicitação explícita do usuário. Durante o desenvolvimento, rode apenas os
  testes relacionados ao código alterado (seção 6, "Execução local"). A suíte completa roda no CI
  (`.github/workflows/ci.yml`) em todo pull request e em todo push na `main`.
- Não use filas (BullMQ), Valkey/Redis nem workers dedicados. Trabalho em background roda no próprio
  processo Node do app (produção em VPS com Docker): `setInterval` no `instrumentation.ts` (ex.:
  agendador interno das integrações) ou tarefa solta do processo disparada por um helper único com
  tratamento de erro (ex.: turno do agente assistente), com o estado persistido no MongoDB.
- O projeto é um app Next.js único com pnpm. Não transforme o repositório em monorepo.
- Antes de implementar ou alterar recurso, tela, módulo ou API, avalie sua cobertura de autorização
  conforme `aicontext/modules/permissions.md`. Se a cobertura existente for suficiente, reutilize-a.
  Se o recurso deveria ser controlável por cargo e ainda não estiver mapeado, pergunte ao usuário
  se o permissionamento deve entrar no plano. Se ele aprovar, inclua a cobertura completa. Quando o
  usuário solicitar explicitamente o mapeamento, considere-o aprovado e garanta a granularidade
  necessária sem pedir nova confirmação sobre sua inclusão.
- **Toda tarefa de desenvolvimento segue o fluxo obrigatório da seção 4**: implementar →
  documentar em `aicontext/` → cobrir com testes Vitest. Não encerre uma tarefa com testes ou
  documentação pendentes sem justificativa explícita.

## 3. Padrões operacionais

### Referências para construção (`./references`)

O diretório `./references` (ignorado pelo git) reúne as referências usadas para construir o CRM.
Nada dentro dele é código deste projeto.

- **`references/smart-desk`** — outro repositório (link simbólico local **opcional** para o Smart
  Desk, ignorado pelo git; pode não existir na sua máquina). Quando presente, é a referência
  **técnica**: estrutura de pastas, padrões de código, componentes, animações, estilos, hooks, testes
  e documentação. **Se ele não existir, siga os padrões já presentes neste repositório.**
  - Os arquivos podem ser **lidos e copiados** (e adaptados) para este repositório.
  - **Nunca importe** arquivos do Smart Desk (`import ... from '../references/smart-desk/...'`,
    alias, `tsconfig` paths ou dependência apontando para ele).
  - **Nunca altere** arquivos do Smart Desk a partir deste repositório.
  - Ao copiar, adapte ao CRM: vocabulário "empresa"/`companyId`, sem `src/core` (os
    equivalentes vivem em `src/lib` e `src/components`), filiais dentro de empresa, permissões via
    `@nandobfer/perfix`.
- Em caso de conflito, a constituição e este guia prevalecem sobre o Smart Desk.

### Empresa pela URL

- Páginas da empresa ficam sob o segmento `/[slug]/...`.
- A empresa é resolvida no servidor a partir do slug e do usuário autenticado. Se o slug não
  existir, a empresa estiver inativa ou o usuário não tiver acesso, chame `notFound()`.
- APIs que operam dados de uma empresa recebem a empresa pela rota e repetem a mesma resolução no
  servidor; nunca confie em `companyId` enviado pelo cliente no corpo da requisição.
- Trocar de empresa é navegar para outro slug. A sessão não fica presa a uma empresa.
- Empresas têm filiais. Usuários são vinculados a empresas e, opcionalmente, a filiais. Um cargo
  pode restringir escopos definidos pelo CRM — `empresa` (acesso à empresa: sem a restrição, o
  cargo alcança todas as empresas ativas; com ela, só as vinculadas ao usuário — regra em
  `resolveCompanyAccess`, `src/lib/auth/context.ts`), `filial` (filiais vinculadas ao usuário
  naquela empresa; exige `empresa`) e `carteira` (itens próprios e sem responsável); com restrição
  e sem valores, o escopo é vazio, nunca global. Ordem: autenticação → acesso à empresa (404) →
  permissão (403) → escopos.

### APIs

- Rotas ficam em `src/app/api`.
- Valide payloads com Zod.
- Proteja rotas com a autenticação do projeto (`withAuthRoute`/`getAuthContext`). Autenticação:
  Auth.js v5 (sessão JWT, `src/auth.ts`; o middleware responde 401 às APIs sem sessão fora de
  `PUBLIC_ROUTE_PATTERNS`), ver `docs/todo-auth.md`.
- Retorne respostas padronizadas compatíveis com `ApiResponse` ou `PaginatedResponse`.
- Em código cliente, use o axios do projeto (`baseURL: '/api'`) e chame endpoints **sem**
  prefixar `/api` (`api.get('/acme/campaigns')`, nunca `api.get('/api/acme/campaigns')`).
- Consumo no cliente passa por hooks com TanStack Query; nada de `fetch` solto em componente.

### API pública por token — documentação OpenAPI obrigatória

- Endpoint público é a rota fora da sessão do usuário, autenticada **apenas por token** e consumível por
  terceiros (por exemplo, a API de entrada das fontes de dados).
- **Sempre que criar, alterar ou remover um endpoint público**, atualize no mesmo commit a
  especificação OpenAPI do projeto: caminho, parâmetros, corpo, respostas por status, exemplos e
  esquema de segurança.
- Corpos e respostas vêm dos mesmos schemas Zod usados pela rota; nunca duplique o contrato à mão
  quando existir schema.

### UI e frontend

- Prefira os componentes do **Design System Zaturno** (`src/components/zaturno`) e, enquanto a
  migração não termina, os Shadcn/Radix já disponíveis; crie wrappers por composição em vez de
  reescrever componentes. Antes de criar componente, procure um equivalente em `src/components/zaturno`
  e `src/components/crm`. Divergências do DS adotadas pelo CRM (acabamento, moldura, recharts,
  Framer Motion, sonner) estão em `aicontext/use-para-atualizar-tema-e-componentes-ui.md`.
- Não coloque regra de negócio complexa dentro de componentes. Extraia lógica para hooks
  (`use*`), serviços ou utilitários da feature.
- Componentes devem ter responsabilidade única e até ~200 linhas; ao se aproximar, decomponha.
- Mantenha responsividade, loading (skeleton), vazio (ícone + texto + ação), erro (com tentar
  novamente) e confirmação explícita em ações críticas (excluir, disparar/abortar campanha,
  alterar dados da empresa).
- Aplique o tema da empresa (cores, logo) a partir do cadastro da empresa resolvida.
- Formulários usam react-hook-form + `zodResolver` com **o mesmo schema Zod da API**, validação em
  tempo real e mensagens pt-BR.
- **Campos de formulário ocupam toda a largura disponível**: nenhum campo, seletor ou grupo termina
  antes do fim da linha (sem `max-w-*`/`w-[...]` em campo). Em grades de 2 colunas, o último campo
  sozinho — inclusive quando outro some por condição — ocupa a linha inteira (`FORM_GRID` de
  `src/components/crm/form-grid.ts`). Escolha única numa lista pequena usa `OptionTabs`. Detalhes em
  `aicontext/use-para-atualizar-tema-e-componentes-ui.md`, "Formulários".
- Feedback de ação usa toasts do **sonner**. Ícones apenas do **lucide-react**. Datas com
  **date-fns** (locale pt-BR).
- Listas com mais de 50 itens usam virtualização (**TanStack Virtual**). Busca local tolerante a
  erro de digitação usa **fuse.js**.
- Filtros de listas e telas compartilháveis ficam na URL (query string como fonte única,
  `history.replaceState`, defaults omitidos), no padrão `useUrlFilters` do Smart Desk.
- Importação de planilha segue o padrão da importação de fretes do Smart Desk: modelo para
  download, upload (react-dropzone), prévia com cada linha classificada (nova, atualização, erro
  com motivo), confirmação gravando só as válidas, permissão própria de importação e auditoria.
  Planilhas são lidas/geradas com **xlsx**.
- Recursos fora do escopo que aparecem na interface são marcados "Em desenvolvimento", sem dados
  simulados nem controles que pareçam funcionar.
- Use `"use client"` só quando houver interatividade; prefira Server Components para leitura.

### Experiência do usuário e animações (Framer Motion)

- A experiência do usuário é prioridade absoluta do produto. A referência de sensação e ritmo é o
  Smart Desk; a referência visual é o Design System Zaturno.
- **Anime sempre que for adequado, e sempre com Framer Motion** (`framer-motion`). Casos em que a
  animação é esperada:
  - entrada/saída de elementos, diálogos, drawers, popovers e toasts (`AnimatePresence`);
  - troca de abas e de etapas de assistentes (`AnimatePresence mode="wait"`);
  - listas que ganham, perdem ou reordenam itens (cards do funil, conversas, filas);
  - feedback de sucesso, erro e carregamento de ações;
  - números e contadores que mudam (números animados, como o `AnimatedNumber` do Smart Desk);
  - reordenação por arrastar (`Reorder` ou dnd-kit + `motion`).
- Não anime com CSS/JS manual nem com outra biblioteca quando o Framer Motion atende. Transições
  triviais de hover/foco podem usar classes Tailwind.
- **Exceção — gráficos:** o desenho das séries (barras crescendo, fatias, linhas) usa a animação
  interna do recharts, desligada com movimento reduzido (`useChartAnimation`). Blocos, cards e abas
  ao redor dos gráficos continuam com Framer Motion.
- **Exceção — rede de partículas da arte da entrada:** o canvas decorativo da coluna direita da moldura de
  entrada (`hero/HeroParticles`) usa **tsParticles** (`@tsparticles/react` + `@tsparticles/slim` +
  `@tsparticles/plugin-manual-particles`), parado e sem interação com movimento reduzido. Não é transição de estado;
  entradas, saídas e demais animações da tela continuam com Framer Motion.
- **Exceção — partículas da página de apresentação (`/`, ZC-9, pedido do dono):** a página pública usa tsParticles
  num fundo único da página inteira, fixo na janela, e na rede do início e do convite final
  (`src/features/landing/components/particles`, ZC-13), cada canvas montado só perto da tela, pausado fora dela e
  ausente com movimento reduzido. As páginas públicas dos agentes (`/agente-<nome>`, ZC-58, pedido do dono) usam a
  mesma casca: o fundo único e a rede do convite final (sem rede no início). Os plugins são registrados pela função
  única `registerParticlesPlugins` (`src/components/particles/register-particles.ts`), a mesma da entrada. Não use
  tsParticles fora da entrada e dessas páginas públicas de marketing.
- Animações são curtas (≈150–300 ms), não bloqueiam a interação nem atrasam dados e respeitam
  `prefers-reduced-motion` (`useReducedMotion`/`MotionConfig reducedMotion="user"`).
- Mutações com efeito visual imediato (mover card, enviar mensagem, atribuir responsável) usam
  **resposta otimista** (TanStack Query) com **reversão animada** e toast em caso de falha.
- Kanban: arrastar e soltar com **dnd-kit** (`@dnd-kit/core`, `@dnd-kit/sortable`) animado com
  Framer Motion; o card acompanha o cursor e as demais cartas abrem espaço com animação.
- Cuidados herdados do Smart Desk:
  - use `layout`/`layoutId` com parcimônia e teste a tela: em páginas com muitos elementos ou
    portais já causaram tela em branco;
  - nos testes Vitest, faça mock de `framer-motion` com `Proxy` passthrough para `motion.*` e
    `AnimatePresence` renderizando os filhos.

### Tempo real (Pusher)

- Tempo real usa **Pusher**: `pusher` no servidor e `pusher-js` no cliente, com credenciais do
  ambiente.
- Eventos são disparados **somente pelo servidor**, depois da mutação persistida e da auditoria.
  O cliente nunca publica eventos.
- Canais são sempre **privados**:
  - dados de uma empresa usam canais **por empresa** (ex.: `private-company-{companyId}-...`, com
    subdivisão por recurso quando necessário). A autorização repete a resolução da empresa, a
    permissão e o escopo de filial; nunca confia em `companyId` enviado pelo cliente;
  - recursos **globais** (ex.: integrações) usam canais privados globais (ex.:
    `private-integration-{id}`), autorizados pela permissão correspondente
    (`integrations.{id}.view`);
  - dado de empresa nunca trafega em canal global.
- Payloads são mínimos (ids e o que mudou), sem dados sensíveis. O cliente reage invalidando ou
  atualizando o cache do TanStack Query.
- Assinatura só no cliente, dentro de `useEffect` com cancelamento na desmontagem, encapsulada em
  hooks da feature (ex.: `useConversationRealtime`).
- Ao reconectar, o cliente refaz as consultas afetadas sem duplicar mensagens nem cards; a tela
  avisa discretamente quando a conexão cai.

### Permissões — pacote `@nandobfer/perfix`

- O permissionamento segue **o mesmo modelo do Smart Desk**, recriado como biblioteca
  `@nandobfer/perfix`, com **escopos de dados generalizados** (vários escopos definidos pela
  aplicação). A biblioteca contém o mecanismo genérico (catálogo em árvore, avaliação, união de
  cargos, coringa `*`, hierarquia, escopos, guardas); o CRM contém as folhas do seu domínio, os
  escopos (`filial`, `carteira`), as definições de cargos no MongoDB e a UI.
- **Atribuições no MongoDB**: cargos e vínculos empresa/filial de cada usuário ficam no perfil
  (`users.atribuicao`, `AssignmentStore` próprio do CRM em `src/lib/auth/assignment-store.ts`; só o
  servidor escreve), pela conta `authId`; o Mongo também guarda o perfil e as definições de cargos.
  Não há "primeiro usuário vira admin": o admin inicial é criado por
  `npx tsx scripts/bootstrap-admin.ts --senha …` e os demais são cadastrados pela administração de
  usuários (convite por e-mail ou senha inicial) ou se cadastram sozinhos (`/sign-up` ou Google) com o perfil padrão da
  integração Perfix. Autenticação: Auth.js v5 (`users.authId = String(_id)`, ver
  `docs/todo-auth.md`).
- A biblioteca é o **Perfix**, repositório público `nandobfer/Perfix` no GitHub, instalado direto
  do git com commit fixo (`"@nandobfer/perfix": "github:nandobfer/Perfix#<commit>"`, como no
  dndicas) por `pnpm install`, sem registry privado nem token. Para atualizar, troque o commit no
  `package.json` e rode `pnpm install`. Não versione clone local nem `pnpm link` da biblioteca.
- Scripts avulsos (ex.: `scripts/bootstrap-admin.ts`) rodam com `npx tsx`; não adicione scripts
  customizados ao `package.json` (só os padrão: `dev`, `build`, `start`, `lint`, `test`).
- Não reimplemente dentro do CRM regras que pertencem ao pacote; se faltar comportamento genérico,
  ele deve entrar no pacote.
- Detalhes do modelo: `aicontext/modules/permissions.md`.

### Banco, auditoria e integrações

- Conecte ao banco antes de usar Mongoose (conexão cacheada, compatível com serverless).
- Toda coleção de dados de negócio tem `companyId` indexado.
- Registre auditoria em mutações críticas (usuário, empresa, data/hora, ação, valores
  antigo/novo).
- Logs estruturados com **Pino**, sempre com `companyId` quando a operação é de uma empresa; nunca
  `console.log` em código de produção.
- Arquivos (ex.: logos das empresas) ficam em **storage S3 compatível**, com chaves prefixadas
  pela empresa e acesso por URL assinada ou pública conforme o caso.
- Use os serviços centrais do projeto (banco, auditoria, logger, storage, realtime, axios) em vez
  de instanciar clientes novos em cada feature.
- URLs e tokens de integração vêm do ambiente; nunca são versionados.

### Guias de primeiros passos e ferramentas de IA

- **Ao alterar uma página descrita num guia** (integração Guias, `aicontext/modules/guides.md`), publique uma versão
  nova do guia daquela rota **só se necessário**: o texto ficou errado, um elemento destacado deixou de existir ou há
  informação nova relevante. Nunca por refactor ou ajuste de layout. Publique pela integração ou pelas ferramentas
  `guias_*` (MCP/assistente).
- **Toda feature nova nasce com as ferramentas equivalentes** no catálogo único `MCP_TOOLS`
  (`src/features/mcp/tools`), que serve o MCP e o agente assistente: cada ferramenta chama a rota ou o serviço real
  (nunca reimplementa a regra), com as mesmas permissões e auditoria com origem, e as destrutivas sob confirmação.
  Operações que criam acesso (credencial, convite, cargo ou permissão) não entram.
- **Páginas novas marcam com `guideTarget(...)`** os elementos que valem destaque e os registram em
  `src/features/guides/catalog/targets.ts`; **toda rota autenticada nova entra em `catalog/routes.ts`** (o teste do
  catálogo compara com os `page.tsx`).

## 4. Fluxo obrigatório: implementar → documentar → testar

Toda tarefa de desenvolvimento (feature, fix ou refactor) **deve** seguir esta ordem, sem exceção.
Não considere a tarefa concluída se qualquer etapa foi pulada.

### Step 1 — Implementação

1. Classifique a mudança como **feature** ou **fix** (palavras como "corrigir", "fix", "bug"
   indicam fix; "adicionar", "implementar", "criar" indicam feature).
2. Explore o codebase e leia o contexto pertinente em `aicontext/` antes de escrever código.
3. Faça a avaliação obrigatória de autorização descrita em `aicontext/modules/permissions.md` e
   resolva eventual decisão com o usuário antes de fechar o plano.
4. Implemente seguindo os padrões do projeto (tipos estritos, arquitetura app/features/lib,
   filtro por `companyId`, auditoria e logging).
5. Registre quais arquivos/módulos foram tocados — você precisará disso nos steps 2 e 3.

### Step 2 — Documentação em `aicontext/`

1. Infira o(s) módulo(s) pelos arquivos modificados (ex.: mudanças em `src/features/campaigns/` →
   doc do módulo `campaigns`).
2. Localize o arquivo de módulo correspondente em `aicontext/modules/` (ou o guia de tópico
   pertinente) e **respeite a estrutura existente**.
3. Regras de atualização:
   - **Feature nova**: adicione uma nova entrada descrevendo comportamento esperado, entradas,
     saídas e regras de negócio.
   - **Fix que muda comportamento documentado**: atualize a descrição existente para refletir o
     comportamento **correto** (descreva o funcionamento atual, não o bug).
   - **Fix interno sem mudança observável**: **não** altere a doc — seria redundante.
   - **Módulo sem doc ainda**: crie o arquivo do módulo em `aicontext/modules/` com a seção
     pertinente e registre-o no índice de `aicontext/README.md`.
4. Não crie docs para módulos que não foram tocados.

### Step 3 — Cobertura de testes (Vitest)

1. Localize testes existentes em `__tests__/` e identifique o padrão (naming `*.test.ts`,
   estrutura de `describe`/`it`, mocks, helpers).
2. Escreva testes seguindo **exatamente** o padrão existente.
3. O que cobrir:
   - **Feature nova**: caminho feliz + ao menos um caso de borda relevante.
   - **Fix**: ao menos um teste de regressão que falharia com o bug antigo e agora passa.
4. Foque em comportamento e regra de negócio, não em detalhes de implementação. Cobertura útil e
   focada no que foi alterado — sem exagero.
5. Rode **apenas** os testes afetados pela mudança (seção 6, "Execução local"); a suíte completa
   fica para o CI do pull request.

### Entregáveis ao final de toda tarefa

- [ ] Código implementado e funcionando.
- [ ] `aicontext/` criado ou atualizado quando a mudança justifica (ou justificativa explícita de
      por que não).
- [ ] Testes Vitest escritos cobrindo a mudança (happy path + borda para feature; regressão para
      fix).

## 5. Stack adotada

Base padrão do projeto. Novas bibliotecas podem ser adicionadas quando necessárias, desde que não
dupliquem a função de uma já adotada.

- Aplicação: app Next.js único, gerenciado com pnpm
- Framework: Next.js 16 + React 19
- Linguagem: TypeScript 5 em modo strict
- UI: Tailwind CSS 4 + Design System Zaturno (tokens `--sp-*` e `src/components/zaturno`) +
  Shadcn/ui + Radix (pacote único `radix-ui`)
- Auth: Auth.js v5 (`next-auth@5.0.0-beta.32`, sessão JWT, Credentials + Google pela integração
  Autenticação, sem adapter) + `bcryptjs` para as senhas (ver `docs/todo-auth.md`)
- Banco: MongoDB + Mongoose
- Permissões: `@nandobfer/perfix`
- Estado assíncrono: TanStack Query (com resposta otimista nas mutações de efeito imediato)
- HTTP no cliente: axios do projeto (`baseURL: '/api'`)
- Validação: Zod
- Formulários: react-hook-form + `@hookform/resolvers` (Zod)
- Animações: Framer Motion (única biblioteca de animação; exceção: partículas da arte da entrada e da página de
  apresentação e das páginas dos agentes, com tsParticles — `@tsparticles/engine`, `@tsparticles/react`, `@tsparticles/slim` e
  `@tsparticles/plugin-manual-particles`, versões exatas e iguais)
- Markdown (termos de uso e política de privacidade): `react-markdown` + `remark-gfm`, pelo `Markdown` de
  `src/components/crm/markdown.tsx` (HTML cru ignorado)
- Arrastar e soltar: dnd-kit (`@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`)
- Virtualização: TanStack Virtual
- Tempo real: Pusher (`pusher` no servidor, `pusher-js` no cliente)
- Memórias de agentes: `@engramind/client` (modo app; o universo de memórias usa `@xyflow/react`, dependência peer
  da lib, só dentro dele)
- Toasts: sonner
- Ícones: lucide-react (^1.x; ícones novos do registro aprovado do Design System)
- Datas: date-fns (locale pt-BR); seletor de datas: react-day-picker
- Busca local: fuse.js
- Emojis (compositor e reações): emoji-picker-react (mesma do Smart Desk)
- Gravação de mensagem de voz: opus-recorder (Ogg Opus em WebAssembly; worker em
  `public/vendor/opus-recorder/`)
- Planilhas: xlsx + react-dropzone
- Gráficos: recharts pelo componente Chart do shadcn/ui (`src/components/ui/chart.tsx`), sempre
  com tooltip padronizado e cores por variáveis `--chart-1..6` (sempre geradas da cor da marca da empresa)
- Utilitários de estilo: `clsx` + `tailwind-merge` (`cn()`), `class-variance-authority`
- Logging: Pino
- Storage de arquivos: S3 compatível (`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`)
- Testes: Vitest + React Testing Library
- Build e execução: scripts de `package.json`
- CI: GitHub Actions (`.github/workflows/ci.yml`) com a suíte Vitest completa em todo pull
  request e em todo push na `main`, dividida em 4 shards paralelos (`--shard=i/4`)
- Deploy: VPS com Docker Compose (`docker-compose.yml`) em produção, prévias e demais ambientes
- Agendador interno (integrações/Crons, como no Smart Desk): `instrumentation.ts`
- Motor de disparo de campanhas (fora do agendador): `setInterval` de 5 s no `instrumentation.ts`
- WhatsApp: WhatsApp Cloud API da Meta (Graph API por `fetch`, sem SDK) por trás de `sendOutbound`
- Central de integrações: `@nandobfer/integracoes` (`github:nandobfer/integracoes#<tag>`, a mesma do Opex; registro
  em `src/features/integrations/registry`, runtime em `src/lib/integrations/runtime.ts`)
- IA: módulo `/ia` da `@nandobfer/integracoes` (desde a `v0.8.2`, ZC-75): "Provedores de IA" e "Agentes", chaveiro,
  consumo e core de agentes; geram pela Vercel AI SDK (`ai` + `@ai-sdk/google`, `@ai-sdk/openai`, `@ai-sdk/anthropic`,
  `@ai-sdk/deepseek`, `@ai-sdk/gateway` e `@ai-sdk/openai-compatible`, este para os provedores customizados). Ver
  `aicontext/modules/ai.md`
- Integrações (cópia do Smart Desk): terminal de logs com `@xterm/xterm` (+ `@xterm/addon-fit`,
  `@xterm/addon-search`), e-mail com `nodemailer`, Swagger UI via CDN (unpkg), sem dependência

## 6. Padrão de testes

- Escreva testes em `__tests__/`.
- Foque em comportamento e regra de negócio, não em detalhes de implementação.
- Use `vi`, `describe`, `it`, `expect`, `beforeEach` e helpers locais conforme os testes
  existentes.
- O setup do Vitest não carrega `@testing-library/jest-dom`. Em testes Vitest, use APIs nativas do
  DOM (`getAttribute`, `hasAttribute`, `classList`, `style`) com matchers nativos; não adicione
  `jest-dom` globalmente nem por arquivo.
- Faça mock apenas do necessário e preserve independência entre casos.
- Para novos fluxos críticos, cubra happy path, falhas esperadas e casos-limite relevantes.
- Fluxos que leem ou alteram dados de empresa cobrem também o caso de slug inexistente/sem acesso
  (404) no teste do próprio fluxo.

### Ambiente dos testes de UI

- **Teste de componente/hook declara `@vitest-environment happy-dom`.** O ambiente padrão do
  projeto é `node` (o `vitest.config.ts` não troca o global); o DOM entra por arquivo. O happy-dom
  monta em ~metade do tempo do jsdom, e é o que torna a suíte paralela viável.
- **`jsdom` é exceção, não padrão.** Hoje 7 arquivos declaram jsdom: `CampaignWizard` e
  `navigation-guard` (interceptação de navegação), `company-hub-view` (cor computada, `rgb()` vs
  hex), `api-tokens-card` (`navigator.clipboard` getter-only), e `chart-animation`,
  `catalog-card-grid` e `offer-active-toggle`, que não registram motivo no docblock (candidatos a
  voltar para o happy-dom).
  Ao criar um teste de UI, comece com happy-dom e só troque se a semântica faltante for necessária
  de fato — e registre o motivo junto do docblock.
- **Não conte com animação real.** O setup de DOM desliga as animações nativas
  (`MotionGlobalConfig.skipAnimations` em `__tests__/setup.ts`): com o happy-dom, cancelar uma
  animação do Framer Motion no desmonte rejeita uma promise fora do teste (`AbortError`) e derruba
  o run inteiro mesmo com todos os testes verdes. Assertivas olham o estado final, não o meio da
  transição.
- **Não ligue `isolate: false`.** Foi medido e recusado (2026-10-27): reusa o worker entre
  arquivos, mas o estado de módulo vaza — mocks de um arquivo chegando no outro, DOM acumulado,
  singleton do Pusher com ref-count alheio e `process.env` de um arquivo valendo no seguinte — e
  117 de 328 arquivos node falham. O motivo também está em comentário no `vitest.config.ts`;
  religar exige antes tornar a suíte inteira livre de estado compartilhado.

### Execução local

- **Nunca rode a suíte completa** (`pnpm test`, `vitest run` sem filtro) sem solicitação explícita
  do usuário. Ela roda no CI (`.github/workflows/ci.yml`) em todo pull request e em todo push na
  `main`.
- Rode só os testes relacionados ao código alterado:
  - pelos arquivos de teste criados, alterados ou que cobrem o código mexido:
    `pnpm vitest run __tests__/features/campaigns/audience.test.ts` ou a pasta do
    módulo (`pnpm vitest run __tests__/features/funnel`);
  - pelo grafo de imports dos arquivos modificados no git: `pnpm vitest run --changed` (ou
    `pnpm vitest run --changed origin/main` para comparar com a branch base). O `vitest.config.ts`
    tira o `package.json` dos `forceRerunTriggers` para que uma mudança de versão não dispare a
    suíte inteira; alterar o próprio `vitest.config.ts` ainda dispara, então nesse caso rode os
    arquivos de teste pelo caminho;
  - por nome do caso, quando útil: `pnpm vitest run <arquivo> -t "<nome do teste>"`.
- Não use caminhos amplos (`__tests__/`, `__tests__/features`) como forma de rodar tudo.
- Corrija as falhas dos testes ligados à sua mudança. Falhas fora desse escopo aparecem no CI do
  pull request.

## 7. WhatsApp — regras específicas

- O WhatsApp (atendimento, templates e disparo de campanhas) fala direto com a Meta (WhatsApp
  Cloud API). Detalhes em `aicontext/modules/whatsapp.md`.
- Todo envio passa por `sendOutbound` (`src/features/whatsapp/outbound.ts`), com o adaptador da Meta
  por trás (`src/features/whatsapp/meta`). Não crie outro ponto de envio nem escolha canal em função
  de negócio; o canal é decidido pela integração **Meta**, nunca por variável de ambiente.
- Cada empresa cadastra um ou mais números em Configurações › WhatsApp (segredos cifrados, nunca
  devolvidos em resposta, tela, log ou auditoria), cada um com o interruptor "Ativo". Não existe número
  padrão: `sendOutbound` recebe `whatsappNumberId` — o da conversa, o da campanha ou o configurado no
  envio sem conversa (resumo matinal, lembrete de visita, propostas e cotações). Sem número ativo, o envio
  falha com `WHATSAPP_NOT_CONFIGURED` e as telas mostram `WhatsAppNotConfiguredNotice`; número
  desativado falha com `WHATSAPP_NUMBER_INACTIVE` e não recebe mensagens.
- Webhook público `/api/webhooks/meta`: valida `X-Hub-Signature-256` antes de processar, responde 200
  a número não cadastrado e entrega a mensagem a todas as empresas que cadastraram o mesmo número.
- Disparo de campanhas: motor próprio (`src/features/campaigns/dispatch`), fora do agendador de
  rotinas — `setInterval` de 5 s no `instrumentation.ts` (lease por campanha).
- Botões de resposta usam `interactive_buttons` com `buttons: Array<{id, title}>`; a apresentação
  (botões ou lista) é decisão do canal de envio. Não force "list message" no lugar de botões.

## 8. Git worktree e ambiente local

Ao criar um `git worktree` para trabalhar numa branch/issue:

- **Copie o `.env` da raiz do repositório principal** para o novo worktree
  (`cp -p <repo-principal>/.env <worktree>/.env`). O worktree é um checkout limpo e o `.env` é
  gitignored, então não vem junto.
- **Nunca crie symlink do `node_modules`** apontando para o repositório principal. O `pnpm` segue o
  symlink e tenta reinstalar no alvo, podendo apagar/reinstalar os módulos do repo principal.
- Para instalar dependências no worktree, rode `pnpm install` normalmente. O `pnpm` usa um store
  global com hardlinks, então a instalação é rápida e isolada.

## 9. Referência de issue em cada commit

- As issues do projeto ficam no GitHub Issues do repositório `nandobfer/zaturno-crm`.
- **Quando o trabalho se originar de uma issue, o título do commit deve obrigatoriamente terminar
  com `(#<número>)`**, por exemplo: `feat(campaigns): adiciona listagem de campanhas (#12)`.
- A referência não pode ser omitida mesmo que a issue já tenha sido citada na conversa, branch ou
  documentação.
- Quando o commit também precisar encerrar automaticamente a issue ao chegar à branch padrão,
  adicione `Closes #<número>` no corpo. Esse trailer é complementar e não substitui o sufixo
  `(#<número>)` no título.

## 10. Checklist mínimo antes de encerrar

1. Li o contexto certo em `aicontext/`.
2. Toda consulta e mutação de dados de negócio está filtrada pelo `companyId` resolvido no slug, e
   slug inexistente/sem acesso resulta em 404.
3. Mantive tipos, autenticação, validação e auditoria quando aplicável.
4. Avaliei se o recurso exige permissões e segui `aicontext/modules/permissions.md`.
5. Segui o fluxo obrigatório da seção 4 (implementar → documentar → testar).
6. Escrevi testes Vitest cobrindo a mudança (ou justifiquei explicitamente por que não) e rodei
   apenas os testes afetados; a suíte completa fica para o CI do pull request.
7. Atualizei a documentação em `aicontext/` se a mudança alterou comportamento, fluxo ou contrato.
8. Se a tarefa veio de uma issue, confirmei o sufixo `(#<número>)` no título do commit.
9. Se criei, alterei ou removi endpoint público por token, atualizei a especificação OpenAPI no
   mesmo commit.
10. Não importei nem alterei arquivos de `references/` (quando existirem).
11. Animei com Framer Motion as transições adequadas, respeitando movimento reduzido, e usei
    resposta otimista com reversão nas mutações de efeito imediato.
12. Eventos de tempo real são disparados pelo servidor, em canais privados da empresa, com payload
    mínimo e autorização que repete empresa, permissão e escopo.
13. Não adicionei biblioteca que duplica a função de outra da seção 5; trabalho em background
    novo roda no próprio processo Node, sem fila nem worker externo, com estado persistido.
14. Feature nova tem as ferramentas equivalentes em `MCP_TOOLS`; página nova tem a rota em `catalog/routes.ts` e os
    elementos destacáveis marcados com `guideTarget(...)`; se alterei uma tela com guia, avaliei se o guia precisa de
    versão nova (só se necessário).

## Agent skills

### Domain docs

Multi-context via `aicontext/README.md`, which maps to per-module docs in `aicontext/modules/` and
topic guides. See `docs/agents/domain.md`.
<!-- rtk-instructions v2 -->
# RTK (Rust Token Killer) - Token-Optimized Commands

## Golden Rule

**Always prefix commands with `rtk`**. If RTK has a dedicated filter, it uses it. If not, it passes through unchanged. This means RTK is always safe to use.

**Important**: Even in command chains with `&&`, use `rtk`:
```bash
# ❌ Wrong
git add . && git commit -m "msg" && git push

# ✅ Correct
rtk git add . && rtk git commit -m "msg" && rtk git push
```

## RTK Commands by Workflow

### Build & Compile (80-90% savings)
```bash
rtk cargo build         # Cargo build output
rtk cargo check         # Cargo check output
rtk cargo clippy        # Clippy warnings grouped by file (80%)
rtk tsc                 # TypeScript errors grouped by file/code (83%)
rtk lint                # ESLint/Biome violations grouped (84%)
rtk prettier --check    # Files needing format only (70%)
rtk next build          # Next.js build with route metrics (87%)
```

### Test (60-99% savings)
```bash
rtk cargo test          # Cargo test failures only (90%)
rtk go test             # Go test failures only (90%)
rtk jest                # Jest failures only (99.5%)
rtk vitest              # Vitest failures only (99.5%)
rtk playwright test     # Playwright failures only (94%)
rtk pytest              # Python test failures only (90%)
rtk rake test           # Ruby test failures only (90%)
rtk rspec               # RSpec test failures only (60%)
rtk test <cmd>          # Generic test wrapper - failures only
```

### Git (59-80% savings)
```bash
rtk git status          # Compact status
rtk git log             # Compact log (works with all git flags)
rtk git diff            # Compact diff (80%)
rtk git show            # Compact show (80%)
rtk git add             # Ultra-compact confirmations (59%)
rtk git commit          # Ultra-compact confirmations (59%)
rtk git push            # Ultra-compact confirmations
rtk git pull            # Ultra-compact confirmations
rtk git branch          # Compact branch list
rtk git fetch           # Compact fetch
rtk git stash           # Compact stash
rtk git worktree        # Compact worktree
```

Note: Git passthrough works for ALL subcommands, even those not explicitly listed.

### GitHub (26-87% savings)
```bash
rtk gh pr view <num>    # Compact PR view (87%)
rtk gh pr checks        # Compact PR checks (79%)
rtk gh run list         # Compact workflow runs (82%)
rtk gh issue list       # Compact issue list (80%)
rtk gh api              # Compact API responses (26%)
```

### JavaScript/TypeScript Tooling (70-90% savings)
```bash
rtk pnpm list           # Compact dependency tree (70%)
rtk pnpm outdated       # Compact outdated packages (80%)
rtk pnpm install        # Compact install output (90%)
rtk npm run <script>    # Compact npm script output
rtk npx <cmd>           # Compact npx command output
rtk prisma              # Prisma without ASCII art (88%)
```

### Files & Search (60-75% savings)
```bash
rtk ls <path>           # Tree format, compact (65%)
rtk read <file>         # Code reading with filtering (60%)
rtk grep <pattern>      # Search grouped by file (75%). Format flags (-c, -l, -L, -o, -Z) run raw.
rtk find <pattern>      # Find grouped by directory (70%)
```

### Analysis & Debug (70-90% savings)
```bash
rtk err <cmd>           # Filter errors only from any command
rtk log <file>          # Deduplicated logs with counts
rtk json <file>         # JSON structure without values
rtk deps                # Dependency overview
rtk env                 # Environment variables compact
rtk summary <cmd>       # Smart summary of command output
rtk diff                # Ultra-compact diffs
```

### Infrastructure (85% savings)
```bash
rtk docker ps           # Compact container list
rtk docker images       # Compact image list
rtk docker logs <c>     # Deduplicated logs
rtk kubectl get         # Compact resource list
rtk kubectl logs        # Deduplicated pod logs
```

### Network (65-70% savings)
```bash
rtk curl <url>          # Compact HTTP responses (70%)
rtk wget <url>          # Compact download output (65%)
```

### Meta Commands
```bash
rtk gain                # View token savings statistics
rtk gain --history      # View command history with savings
rtk discover            # Analyze Claude Code sessions for missed RTK usage
rtk proxy <cmd>         # Run command without filtering (for debugging)
rtk init                # Add RTK instructions to CLAUDE.md
rtk init --global       # Add RTK to ~/.claude/CLAUDE.md
```

## Token Savings Overview

| Category | Commands | Typical Savings |
|----------|----------|-----------------|
| Tests | vitest, playwright, cargo test | 90-99% |
| Build | next, tsc, lint, prettier | 70-87% |
| Git | status, log, diff, add, commit | 59-80% |
| GitHub | gh pr, gh run, gh issue | 26-87% |
| Package Managers | pnpm, npm, npx | 70-90% |
| Files | ls, read, grep, find | 60-75% |
| Infrastructure | docker, kubectl | 85% |
| Network | curl, wget | 65-70% |

Overall average: **60-90% token reduction** on common development operations.
<!-- /rtk-instructions -->
