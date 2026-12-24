# Use Sempre Que Desenvolver

Este arquivo contém diretrizes gerais que devem ser seguidas em TODOS os desenvolvimentos no Zaturno
CRM.

> Este documento descreve as
> diretrizes que o código deve seguir; ao criar um serviço central novo, documente aqui o seu
> caminho real e o uso esperado.

## Índice de Documentação (Para Agentes de IA)

- **[README.md](./README.md)** — índice completo e guia de uso de toda a documentação
- **[use-diretrizes-do-projeto.md](./use-diretrizes-do-projeto.md)** — arquitetura e decisões técnicas
- **[modules/permissions.md](./modules/permissions.md)** — catálogo, avaliação obrigatória e
  cobertura de autorização
- **[use-para-atualizar-tema-e-componentes-ui.md](./use-para-atualizar-tema-e-componentes-ui.md)**
  — tema da empresa, componentes, animações, formulários, filtros na URL

| Situação | Arquivo a Consultar |
|----------|-------------------|
| Criar ou alterar recurso, tela, módulo ou API sujeito a autorização | `modules/permissions.md` |
| Entender por que algo foi feito de determinada forma | `use-diretrizes-do-projeto.md` |
| Mensageria, atendimento, WhatsApp, disparo de campanhas | `modules/conversations.md` e `modules/campaigns.md` (canal WhatsApp em desenvolvimento) |
| Tela, componente, tema, animação ou formulário | `use-para-atualizar-tema-e-componentes-ui.md` |
| Regras gerais de desenvolvimento | Este arquivo |

## Conceito do Projeto

- Um único app Next.js, um único domínio, um único banco.
- Cada **empresa** (coleção `companies`) é um CRM independente do ponto de vista do usuário:
  dados, identidade visual (cores, logo) e configurações próprias.
- A empresa ativa é definida pela URL: `/<slug>/...`. Trocar de empresa é navegar para outro slug.
- Um usuário pode acessar várias empresas; seus cargos e permissões são globais (ver
  `modules/permissions.md`).
- Empresas têm filiais. O usuário pode ser vinculado a filiais de cada empresa, e um cargo pode
  restringir escopos (`empresa`, `filial`, `carteira`); com restrição e sem valores, escopo vazio
  (sem restringir `empresa`, o cargo acessa todas as empresas ativas).
- A experiência do usuário é prioridade: animações com Framer Motion, resposta otimista e tempo
  real com Pusher.

## Princípios de Desenvolvimento

### 1. Separação de Responsabilidades
- **App** (`src/app`): rotas, páginas, layouts e route handlers do Next.js
- **Features** (`src/features`): lógica de negócio de cada módulo
- **Lib** (`src/lib`): infraestrutura compartilhada — conexão com banco, modelos, logger,
  adapters de integração e constantes

### 2. Type Safety First
- Use TypeScript em modo `strict`
- Defina tipos explícitos para funções públicas, props e retornos
- Derive tipos de schemas Zod (`z.infer`) em vez de duplicar contratos
- Documente tipos complexos com JSDoc

### 3. Empresa pela URL (obrigatório)

- Páginas da empresa ficam sob `src/app/[slug]/...`.
- O layout do segmento `[slug]` resolve a empresa **no servidor** a partir do slug e do usuário
  autenticado. A resolução falha quando:
  - o slug não existe;
  - a empresa está inativa;
  - o usuário não tem acesso à empresa.
  Em todos os casos, chame `notFound()`: a resposta é a mesma 404 genérica, sem revelar se a
  empresa existe.
- APIs de dados de uma empresa recebem o slug pela rota (ex.: `src/app/api/[slug]/...`) e repetem a
  mesma resolução. Nunca aceite `companyId` vindo do corpo, query ou header do cliente.
- Toda query e mutação de dados de negócio inclui `companyId` no filtro. Toda coleção de dados de
  negócio tem `companyId` indexado (normalmente como prefixo dos índices compostos).
- A identidade visual (cores, logo) é aplicada a partir do cadastro da empresa resolvida; nunca
  hardcoded.
- Use o vocabulário "empresa"/`companyId`/`companies`; não use "tenant".

### 4. Logging e Auditoria
- Telemetria de produção (`src/lib/analytics/`): use somente nomes fixos para operações e páginas; nunca envie
  contexto do usuário, da empresa ou do cliente. Ver [Telemetria](./modules/telemetry.md).
- Mutações críticas (campanhas, disparos, contatos, configurações da empresa, cargos) registram
  auditoria com usuário, empresa, data/hora, ação e valores antigo/novo.
- Logs usam **Pino** pelo logger central (`src/lib/logger.ts`), estruturados (JSON em produção), e
  sempre incluem o `companyId` quando a operação é de uma empresa. Nunca `console.log` em código
  de produção.
- Entidades persistidas têm `createdBy`, `createdAt`, `updatedBy`, `updatedAt`.

### 5. Tratamento de Erros
- Trate erros com contexto (operação, usuário, empresa) no log.
- APIs retornam respostas estruturadas (`ApiResponse`/`PaginatedResponse`) com mensagens pt-BR.
- Nunca exponha stack trace, detalhes internos ou existência de outra empresa ao cliente.

### 6. Padrões de Nomenclatura
- **Componentes**: PascalCase (`CampaignCard.tsx`)
- **Funções/variáveis**: camelCase (`getCampaigns`)
- **Constantes**: UPPER_SNAKE_CASE (`MAX_BUTTONS`)
- **Arquivos de serviço**: kebab-case (`campaign-service.ts`)
- **Pastas**: kebab-case (`contact-lists`)

### 7. Estrutura de Arquivos
```
src/
├── app/
│   ├── [slug]/            # Páginas da empresa (resolução + tema no layout)
│   └── api/               # API Routes
├── features/
│   └── [feature-name]/
│       ├── components/
│       ├── hooks/
│       ├── services/
│       ├── schemas/
│       ├── types/
│       └── utils/
├── components/
│   └── ui/                # Componentes Shadcn/Radix
└── lib/
    ├── db/                # Conexão e modelos Mongoose
    ├── logger.ts          # Pino
    ├── pusher/            # Pusher (servidor e cliente)
    ├── storage/           # S3 compatível
    ├── api.ts             # axios (baseURL '/api')
    ├── utils.ts           # cn() e utilitários
    └── constants/
```

### 8. Experiência do usuário e animações
- Anime com **Framer Motion** toda transição de estado perceptível quando adequado: entrada/saída
  (`AnimatePresence`), abas e etapas (`mode="wait"`), listas e reordenação, diálogos, feedback de
  sucesso/erro e números que mudam. Não use outra biblioteca nem CSS/JS manual para isso.
- Animações curtas (≈150–300 ms), sem bloquear interação, respeitando `prefers-reduced-motion`.
- Mutações de efeito imediato usam resposta otimista (TanStack Query) com reversão animada e toast
  (**sonner**) em caso de falha.
- Detalhes e cuidados (`layout`/`layoutId`, mock em testes): `use-para-atualizar-tema-e-componentes-ui.md`.

### 9. Tempo real (Pusher)
- Serviço central em `src/lib/pusher/` (`server.ts` com `pusher`, `client.ts` com `pusher-js`;
  nomes e regras dos canais em `channels.ts`, `channel-names.ts` e `channel-auth.ts`).
- Dispare eventos só no servidor, depois de persistir a mutação e registrar a auditoria.
- Canais privados por empresa: `private-company-{companyId}-{recurso}`. A rota de autorização
  (`src/app/api/pusher/auth/route.ts`) lê o `companyId` do nome do canal, confere o acesso à empresa,
  a permissão e o escopo de filial e só então autoriza o canal; nunca aceita `companyId` do corpo.
- Payload mínimo (ids e o que mudou). O cliente reage invalidando/atualizando o cache do TanStack
  Query, em hooks da feature (`use*Realtime`) com assinatura dentro de `useEffect` e cancelamento
  na desmontagem.
- Ao reconectar, refaça as consultas afetadas sem duplicar itens; avise discretamente quando a
  conexão cair.

### 10. Consumo de API no cliente
- Use o axios central (`src/lib/api.ts`, `baseURL: '/api'`) e chame endpoints **sem** o prefixo
  `/api`: `api.get('/acme/campaigns')` → `GET /api/acme/campaigns`.
- Toda chamada passa por hooks com TanStack Query (`useQuery`/`useMutation`) da feature; nada de
  `fetch` solto em componente.
- Formulários usam react-hook-form + `zodResolver` com o mesmo schema Zod validado na API.

### 11. Avaliação de autorização

Antes de implementar ou alterar qualquer capacidade funcional, avalie se as permissões existentes
cobrem adequadamente a tela, as ações, as APIs e o escopo dos dados. Siga obrigatoriamente
`modules/permissions.md`: se faltar uma permissão que o recurso mereça, pergunte ao usuário se ela
deve entrar no plano; se o pedido já exigir o mapeamento, implemente a cobertura completa sem pedir
nova confirmação sobre sua inclusão.

A verificação de acesso à empresa (item 3) acontece **antes** da verificação de permissão: sem
acesso à empresa a resposta é 404, não 403. Depois da permissão aplica-se o escopo de filial.

### 12. Integrações
- O WhatsApp (atendimento, templates e disparo de campanhas) fala direto com a Meta pelo número de
  cada empresa. Todo envio passa por `sendOutbound` (`src/features/whatsapp/outbound.ts`); sem
  número devolve `WHATSAPP_NOT_CONFIGURED` (ver `modules/whatsapp.md`).
- Não crie workers nem filas. Processo em background só no agendador interno ou no motor de disparo
  de campanhas (`instrumentation.ts` no Docker e Vercel Cron na Vercel, o mesmo motor); disparo de
  campanhas nunca é rotina do agendador de rotinas.
- Arquivos (logos das empresas) ficam em storage **S3 compatível** pelo serviço central
  (`src/lib/storage/`), com chaves prefixadas pela empresa (`companies/{companyId}/...`).
- URLs e tokens vêm do ambiente; nunca são versionados.

## Documentação

Sempre que criar um novo módulo em `src/features`:
1. Crie documentação em `aicontext/modules/[module-name].md`
2. Descreva: objetivo, schemas, fluxo de dados, APIs, permissões e regras de negócio
3. Registre o módulo no índice de `aicontext/README.md`
4. Mantenha atualizado conforme o fluxo obrigatório do `AGENTS.md`

## Testes

Escreva testes Vitest em `__tests__/` para:
- Serviços e APIs
- Hooks customizados
- Componentes complexos
- Lógica de negócio crítica
- Resolução da empresa: slug inexistente e usuário sem acesso resultam em 404

O setup do Vitest não carrega `@testing-library/jest-dom`; use APIs nativas do DOM. Componentes
animados usam mock de `framer-motion` (`Proxy` passthrough para `motion.*` e `AnimatePresence`
renderizando os filhos); hooks de tempo real usam mock de `pusher-js`.

Arquivo de teste de UI declara `@vitest-environment happy-dom` (o padrão do projeto é `node`;
`jsdom` só nas exceções que dependem de semântica que o happy-dom não reproduz — os motivos estão
no `AGENTS.md`, seção 6). Não conte com animação real nos testes: o setup desliga as animações
nativas do Framer Motion.

## Commits

Mensagens de commit claras, com sufixo de issue quando houver:
```
feat(campaigns): adiciona listagem de campanhas (#12)
fix(contacts): corrige filtro por empresa na busca (#15)
docs: atualiza documentação de permissões
```

## Performance

- Use `"use client"` apenas quando necessário (interatividade)
- Prefira Server Components para leitura de dados
- Otimize imagens com `next/image` (inclusive logos das empresas)
- Use lazy loading para componentes pesados e virtualização em listas com mais de 50 itens

## Acessibilidade

- Use semântica HTML apropriada
- Adicione labels em formulários
- Teste navegação por teclado
- Garanta contraste adequado também com as cores da empresa (o tema não pode tornar o texto
  ilegível)

## Segurança

- NUNCA exponha secrets no client-side
- Valide inputs no servidor com Zod
- Nunca confie em `companyId` enviado pelo cliente
- Use variáveis de ambiente para configurações sensíveis
- Sanitize dados antes de renderizar HTML

---

**Lembre-se**: cada empresa é um CRM. Nenhum dado de uma empresa pode aparecer em outra.
