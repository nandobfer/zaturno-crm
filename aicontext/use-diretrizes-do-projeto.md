# Diretrizes Consolidadas do Projeto

Este arquivo consolida as diretrizes e decisões arquiteturais do Zaturno CRM. Ele é a
referência das decisões técnicas do projeto: se uma proposta contradiz uma decisão registrada aqui, explicite a
contradição em vez de sobrescrevê-la silenciosamente.

## Visão Geral do Projeto

### Objetivo

CRM de marketing e campanhas da Zaturno operado como **multiplicador de CRM**:

- cada empresa cadastrada tem o seu CRM (dados, identidade visual e configurações próprias);
- todas as empresas são servidas pelo mesmo app Next.js, no mesmo domínio e no mesmo banco;
- a empresa é selecionada pela URL, através do seu `slug`;
- mensageria, atendimento via WhatsApp e disparo de campanhas são do produto, falando direto com a
  Meta (WhatsApp Cloud API) pelo número de cada empresa.

## Arquitetura

### Estrutura de Diretórios (prevista)

```
src/
├── app/
│   ├── (auth)/             # Páginas públicas de autenticação (entrada e cadastro, Auth.js)
│   ├── [slug]/             # CRM da empresa: layout resolve empresa + tema
│   └── api/                # API Routes (dados da empresa sob /api/[slug]/...)
├── features/               # Módulos de negócio (companies, clients, campaigns, ...)
├── components/ui/          # Componentes Shadcn/Radix
└── lib/
    ├── db/                 # Conexão cacheada e modelos Mongoose
    ├── permissions/        # Folhas do catálogo do CRM + adapters do @nandobfer/perfix
    ├── logger.ts           # Pino
    ├── pusher/             # Pusher (servidor e cliente)
    ├── storage/            # S3 compatível
    ├── api.ts              # axios (baseURL '/api')
    └── constants/
```

### Princípios Arquiteturais

1. **Separation of Concerns**: App / Features / Lib
2. **Empresa explícita**: toda operação de negócio conhece seu `companyId`
3. **Simplicidade**: um app, um domínio, um banco; sem infraestrutura que o projeto não precisa
4. **Type Safety First**: TypeScript strict mode
5. **API-First**: APIs padronizadas, validadas e documentadas
6. **Contrato externo na fonte**: integrações consultam a documentação oficial do sistema
   integrado, sem cópias locais

## Decisões Arquiteturais Importantes

### 1. Multi-empresa por slug em um único domínio

**Decisão**: cada empresa é identificada por um `slug` único na URL (`/<slug>/...`), resolvido em
runtime no servidor. Não há subdomínio nem domínio por empresa.

**Razão**:
- um único deploy e um único domínio para administrar;
- trocar de empresa é apenas navegar para outro slug;
- nenhuma configuração de DNS por empresa.

**Implicações**:
- o layout de `[slug]` resolve empresa + acesso do usuário e chama `notFound()` em qualquer falha
  (slug inexistente, empresa inativa, usuário sem acesso) — sempre a mesma 404 genérica;
- APIs repetem a resolução pelo slug da rota e nunca confiam em `companyId` do cliente;
- toda coleção de negócio tem `companyId` indexado e toda query o inclui;
- a identidade visual (cores, logo) vem do documento da empresa em `companies`.

**Deliberadamente fora**: termo "tenant", repositório com contexto obrigatório, validação
`$jsonSchema` no banco e suítes dedicadas a vazamento. Adotá-los exige emenda à constituição.

### 2. Autenticação: Auth.js v5

**Decisão**: **Auth.js v5** (`next-auth@5.0.0-beta.32`) com **sessão JWT** e **sem adapter**: a conta é
o próprio perfil (`users`), com `authId = String(_id)` e a senha em `users.senhaHash` (bcryptjs, custo
12, `select: false`). Providers: e-mail e senha (Credentials) e Google (só quando a integração
**Autenticação** tem Client ID + secret). A configuração é montada a cada requisição (`src/auth.ts`,
inicialização preguiçosa) para ler a integração: Google e duração da sessão.

**Razão**: a autorização já lê perfil, cargos e vínculos no Mongo a cada requisição
(`src/lib/auth/server.ts`); a sessão só precisa dizer QUAL conta está logada. JWT dispensa coleção de
sessões e funciona na Vercel e no Docker. O middleware lê o JWT com `getToken` (sem banco, edge) e não
importa `src/auth.ts`.

**Implementação que vale**:
- as atribuições de cada usuário (cargos e vínculos empresa/filial) ficam no perfil
  (`users.atribuicao`), escritas só pelo servidor; as definições de cargos (permissões e escopos) e
  o perfil do usuário também ficam no MongoDB (ver `modules/permissions.md` e
  `modules/users-access.md`);
- `getSessionAuthId()` (`src/lib/auth/session.ts`) devolve `session.user.id` (= `users.authId`);
- novos usuários são cadastrados pela administração (convite por e-mail ou senha inicial; senha temporária no
  lote), se
  cadastram sozinhos em `/sign-up` ou entram pela primeira vez com o Google — esses dois recebem o
  perfil padrão da integração Autenticação; o admin inicial é criado por
  `npx tsx scripts/bootstrap-admin.ts --senha …`;
- toda criação de conta passa por `createProfileWithAccount`
  (`src/features/users/services/account-admin.ts`);
- pendências (convite, troca/redefinição de senha, Entra ID) em `docs/todo-auth.md`.

### 3. Banco de Dados: MongoDB + Mongoose

**Decisão**: MongoDB com Mongoose, em um único banco compartilhado por todas as empresas.

**Razão**:
- schema flexível;
- Mongoose fornece validação e tipos;
- conexão cacheada evita conexões múltiplas (importante em ambiente serverless na Vercel).

**Implementação**:
- conectar antes de usar Mongoose;
- `companyId` obrigatório e indexado em toda coleção de negócio;
- timestamps e campos de auditoria (`createdBy`, `updatedBy`) nos schemas.

### 4. Permissões: pacote `@nandobfer/perfix`

**Decisão**: reutilizar **o mesmo modelo de permissionamento do Smart Desk**, recriado como pacote
(GitHub) `@nandobfer/perfix`.

**Razão**: o modelo já está validado em produção no Smart Desk; extraí-lo em pacote evita
divergência entre projetos.

**Implementação**:
- o pacote contém o mecanismo genérico (catálogo em árvore, avaliação, união de cargos, coringa
  `*`, flag `sensitive`, hierarquia de cargos, escopos de dados genéricos, guardas de API e de UI);
- o CRM contém as folhas do seu domínio, os escopos (`empresa`, `filial`, `carteira`), os cargos iniciais e
  os adapters (atribuições em `users.atribuicao`, cargos no Mongoose, React);
- cargos são **globais**: valem da mesma forma em todas as empresas que o usuário acessa;
- empresas têm filiais; um cargo pode restringir um ou mais escopos (empresa, filial, carteira), com a
  restrição vencendo entre cargos, como no Smart Desk; sem restringir `empresa`, o cargo acessa todas
  as empresas ativas; restringindo, só as vinculadas ao usuário;
- o pacote é o Perfix (`nandobfer/Perfix`, público), instalado do GitHub com commit fixo
  (`github:nandobfer/Perfix#<commit>`) por `pnpm install`, sem registry privado nem token.

### 5. Mensageria, atendimento e disparo: canal WhatsApp próprio na Meta

**Decisão**: o Zaturno fala direto com a WhatsApp Cloud API da Meta (Graph API por `fetch`), no
lugar do orquestrador externo. Cada empresa cadastra o próprio número; a integração global `meta`
guarda só o que vale para todas. O disparo de campanhas tem motor próprio.

**Razão**: o canal passa a ser parte do produto, sem depender de um sistema externo, e cada empresa
usa o próprio número.

**Implementação** (detalhes em `modules/whatsapp.md` e `modules/campaigns.md`, "Disparo"):
- todo envio passa pela costura `sendOutbound` (`src/features/whatsapp/outbound.ts`, tipos
  `OutboundInstruction`/`OutboundSendInput`/`OutboundSendResult`), com idempotência por chave e o
  adaptador da Meta por trás; sem número → `failed` com `WHATSAPP_NOT_CONFIGURED`;
- webhook público `/api/webhooks/meta` com assinatura `X-Hub-Signature-256` por App Secret do número;
- motor de disparo `runCampaignDispatchTick` (lease por campanha, reserva por destinatário, ritmo,
  janela, cota de 24 h, pausa automática), com relógio `setInterval` no `instrumentation.ts`.

### 6. Background no próprio processo Node; sem filas nem workers dedicados

**Decisão**: o CRM não usa BullMQ, Valkey/Redis nem workers dedicados. Trabalho em background roda
no próprio processo Node do app (produção em VPS), com o estado persistido no MongoDB e
reconciliação quando não há processo vivo (constituição 5.0.0).

**Exemplos adotados**:
- agendador interno das integrações (Crons), copiado do Smart Desk: `src/instrumentation.ts` inicia o
  tick por `setInterval`; cada rotina é reivindicada por lease (só uma instância executa);
- turno do Agente Assistente (ZC-55): tarefa solta do processo, disparada pelo helper único
  `launchDetachedTurn`, com batimento na sessão e reconciliação do turno órfão
  (`modules/assistant.md`).

**Razão**: produção, prévias e demais ambientes são processos contínuos em Docker; trabalho longo
não pode depender da conexão de quem pediu.

**Implicação**: disparo e agendamento de campanhas **nunca** usam o agendador de rotinas; têm motor
próprio (`features/campaigns/dispatch`).

### 7. App único com pnpm

**Decisão**: um único app Next.js gerenciado com pnpm; sem monorepo.

**Razão**: o escopo do projeto não justifica múltiplos pacotes. O `@nandobfer/perfix` é um pacote
à parte, consumido como dependência, e não um workspace deste repositório.

### 8. UI: Shadcn + Tailwind, tema por empresa

**Decisão**: Shadcn/ui + Radix + Tailwind CSS 4, com tema aplicado por empresa.

**Implementação**:
- as cores da empresa são aplicadas como variáveis CSS no layout de `[slug]`;
- o logo vem do cadastro da empresa;
- componentes nunca hardcodam cores de marca;
- ícones: lucide-react; toasts: sonner; datas: date-fns;
- detalhes: `use-para-atualizar-tema-e-componentes-ui.md`.

### 10. Experiência do usuário: Framer Motion como biblioteca de animação

**Decisão**: a experiência do usuário é prioridade; toda transição de estado perceptível é
animada quando adequado, sempre com Framer Motion. Arrastar e soltar usa dnd-kit.

**Razão**: mesma base do Smart Desk (animações, `AnimatedNumber`, `Reorder`, abas animadas), com
sensação consistente e testes previsíveis (mock passthrough).

**Implicações**:
- animações curtas, não bloqueantes, respeitando `prefers-reduced-motion`;
- mutações de efeito imediato com resposta otimista e reversão animada;
- proibido adicionar outra biblioteca de animação.

### 11. Tempo real: Pusher

**Decisão**: atualizações em tempo real (mensagens, status de entrega, não lidas, funil) via
Pusher, como no Smart Desk.

**Razão**: serviço gerenciado, compatível com serverless na Vercel (sem WebSocket próprio nem
processo long-running).

**Implicações**:
- eventos disparados só pelo servidor, após persistência e auditoria;
- canais sempre privados: dados de empresa em canais por empresa (`private-company-{companyId}-...`),
  autorizados por rota que repete empresa, permissão e escopo de filial; recursos globais (ex.:
  integrações) em canais privados globais (`private-integration-{id}`), autorizados pela permissão
  correspondente; dado de empresa nunca em canal global;
- payload mínimo; o cliente invalida/atualiza o cache do TanStack Query.

### 12. Storage de arquivos: S3 compatível

**Decisão**: arquivos (logos das empresas e anexos futuros) em storage S3 compatível
(`@aws-sdk/client-s3`), com chaves prefixadas por empresa.

**Razão**: mesmo padrão do Smart Desk e independente do provedor.

### 9. Deploy: VPS com Docker em todos os ambientes

**Decisão**: produção, prévias e demais ambientes em container Docker (`docker-compose.yml`) numa
VPS (constituição 5.0.0). Ambiente na Vercel não é suportado: o `vercel.json` (deploy e crons)
continua no repositório só como legado, sem garantia — lá, por exemplo, o turno solto do assistente
pode ser encerrado junto com a função e fechar o chat voltaria a cortar a resposta.

**Implicações**:
- o processo do app é contínuo: estado em memória do processo (ex.: hub dos turnos do assistente) é
  permitido, desde que o estado de negócio fique no banco e haja reconciliação depois de reinício;
- conexão de banco cacheada;
- configuração exclusivamente por variáveis de ambiente.

### Versão do Next fixada: 16.4.5

**Decisão**: `next` e `eslint-config-next` ficam fixados em `16.4.5`, sem `^`/`~` no
`package.json`.

**Motivo**: com o `16.1.4`, o `next build` da imagem Docker (Turbopack) travava em *"Creating an
optimized production build"* de forma silenciosa: nenhum artefato novo em `.next`, nenhuma linha
nova no log, cerca de 10,7 GB de RSS e o processo queimando CPU em kernel — refault de página
(~19 mil falhas *major* por 10 s, ~185 MB/s relidos do disco) até o `timeout` do job de deploy.
É o mesmo defeito que o Opex sofreu com o Turbopack dessa versão (panic interno) e resolveu
atualizando para a `16.4.5`.

**Implicações**:
- trocar de versão não é um ajuste isolado: altera `package.json`, regenera o `pnpm-lock.yaml` e
  exige validação com `tsc --noEmit`, `eslint` e os testes afetados;
- `eslint-config-next` sempre acompanha a versão do `next` (as regras de hooks mudam junto);
- o `Dockerfile` já fixa `NEXT_CPU_COUNT=2` e `NODE_OPTIONS=--max-old-space-size=4096` no estágio
  de build por causa do host de memória curta — o limite do heap JS, porém, não contém o consumo do
  Turbopack (Rust), então uma build que estoure a memória do host aparece como travamento, não
  como erro.

### Build de produção com Webpack

**Decisão**: o script `build` é `next build --webpack`. O `dev` continua com Turbopack.

**Motivo**: medido em 26/11/2026 no mesmo commit e no mesmo builder do deploy. O Turbopack levou
783 s no passo de build (compilação 6,8 min, TypeScript 4,1 min) com pico de ~25 GB de memória
nativa, que estourava o limite do builder e fazia swap (ou OOM kill). O Webpack levou 334 s
(compilação 2,7 min, TypeScript 54 s) com pico de ~6,8 GB, sem swap.

**Implicações**:
- o Webpack também compila o `src/instrumentation.ts` para o runtime edge: os `import()` de módulos
  Node ficam **dentro** de `if (process.env.NEXT_RUNTIME === "nodejs") { ... }`. Um `return`
  antecipado faz o build falhar com `Can't resolve 'child_process'`/`'fs'`/`'stream'`;
- os avisos do `jose` (via next-auth) sobre `CompressionStream` no Edge Runtime são esperados;
- configuração de bundler vai na chave `webpack` do `next.config.ts`, não em `turbopack`;
- o rastreamento do Webpack não segue arquivos carregados por `createRequire` ou caminho dinâmico em pacotes de
  `serverExternalPackages`. As fontes padrão do pdfkit (`standard-fonts/*.cjs`) ficaram fora do standalone e nenhum
  PDF era gerado (ZC-60). Arquivos assim entram em `outputFileTracingIncludes` (as do pdfkit pelas rotas de
  `PDF_ROUTES`), e o runner do `Dockerfile` gera um PDF de verificação (`scripts/check-pdf-render.mjs`) para a
  imagem não sair sem elas. A verificação roda no build da imagem do deploy; o CI (`ci.yml`) não builda a imagem,
  para não repetir o build do deploy (levava o CI de ~5 para ~17 min);
- script que roda no runner da imagem não resolve pacote por nome a partir de `/app/scripts`: o Webpack embute o
  React nos chunks e o `node_modules` do standalone só tem o que foi rastreado (`Cannot find package 'react'` no
  deploy de 27/11/2026). Use só módulos `node:*` e carregue o pacote pelo caminho real dentro do `.pnpm` (o
  `check-pdf-render.mjs` importa o `js/pdfkit.node.mjs` vizinho do `@react-pdf/renderer` e o próprio renderer, com o
  `react` resolvido a partir da pasta do renderer).

## Segurança

### Proteção de Rotas

- Todas as rotas requerem autenticação, exceto as explicitamente públicas (páginas de login e
  endpoints por token, como a API de entrada).
- O middleware (`src/middleware.ts`) **protege ativamente** as rotas fora de `PUBLIC_ROUTE_PATTERNS`
  (JWT do Auth.js por `getToken`): página sem sessão → `/sign-in?callbackUrl=…`; API → 401 JSON; quem
  já tem sessão e abre `/sign-in`/`/sign-up` vai para `/`. Perfil inativo, permissões e empresa são
  decididos no servidor.

### Acesso à Empresa

- Ordem de verificação: autenticação → acesso à empresa (falha = 404) → permissão (falha = 403)
  → escopo de filial.
- A empresa é sempre derivada do slug da rota no servidor.

### Validação de Dados

- Todo input de API é validado com Zod no servidor.

### Secrets

- Nunca commitar secrets; `.env` é gitignored e um `.env.example` documenta as variáveis.
- URLs e tokens de integração vêm do ambiente ou do cadastro cifrado das integrações.

## Padrões de API

### Formato de Resposta Padrão

**Sucesso**:
```typescript
{
  success: true,
  data: { /* dados */ }
}
```

**Erro**:
```typescript
{
  success: false,
  error: "Mensagem amigável em pt-BR",
  code: "ERROR_CODE",
  details?: unknown // Opcional (ex.: erros de validação Zod)
}
```

### Paginação

```typescript
{
  success: true,
  data: [ /* itens */ ],
  pagination: { page: 1, limit: 10, total: 100, totalPages: 10 }
}
```

### Códigos HTTP

- `200`: Sucesso (GET, PUT, PATCH)
- `201`: Criado (POST)
- `204`: Sem conteúdo (DELETE)
- `400`: Bad Request (validação)
- `401`: Não autenticado
- `403`: Sem permissão (usuário tem acesso à empresa, mas não à ação)
- `404`: Não encontrado — inclui slug inexistente e usuário sem acesso à empresa
- `500`: Erro interno

### Endpoints públicos por token

Toda criação, alteração ou remoção de endpoint público atualiza a especificação OpenAPI do projeto
no mesmo commit, gerada a partir dos schemas Zod da rota.

## Testes

- Vitest + React Testing Library, em `__tests__/` espelhando `src/`.
- Mock apenas de serviços externos (sessão, canal WhatsApp — `@/features/whatsapp/outbound`) e do necessário.
- Foco em comportamento e regra de negócio.
- Fluxos de dados de empresa cobrem o caso de slug inexistente/sem acesso (404).
- Sem `@testing-library/jest-dom`: usar APIs nativas do DOM.

## Documentação

### Estrutura

```
aicontext/
├── README.md                       # Índice
├── use-sempre-que-desenvolver.md   # Regras gerais
├── use-diretrizes-do-projeto.md    # Este arquivo (decisões)
└── modules/
    └── permissions.md              # Permissões e autorização
```

### Princípio

**"Context-Driven Development"**: fornecer o contexto certo na hora certa.

### Nomenclatura

- `use-sempre-*`: aplicado sempre
- `use-quando-*`: contextos específicos
- `use-para-*`: tarefas específicas
- `modules/*`: documentação de módulos de negócio

## Checklist de Qualidade

### Para Novo Desenvolvimento

- [ ] Código em TypeScript strict
- [ ] APIs seguem formato padronizado
- [ ] Validação com Zod
- [ ] Autenticação verificada
- [ ] Empresa resolvida pelo slug no servidor; 404 para slug inexistente/sem acesso
- [ ] Toda query/mutação filtrada por `companyId`
- [ ] Cobertura de autorização avaliada conforme `modules/permissions.md`
- [ ] Auditoria de ações críticas (com empresa)
- [ ] Tema/logo vindos do cadastro da empresa
- [ ] Documentação atualizada

### Para Pull Request

- [ ] Testes passando
- [ ] Lint e TypeScript sem erros
- [ ] Documentação em `aicontext/modules/` (se novo módulo)
- [ ] `.env.example` atualizado (se novas variáveis)
- [ ] OpenAPI atualizada (se endpoint público por token mudou)

---

**Mantido por**: Equipe Zaturno
**Última atualização**: 2026-09-25
