<!--
SYNC IMPACT REPORT
==================
Version Change: 4.1.0 → 5.0.0 (MAJOR: deploy e processos em background redefinidos — produção em VPS)
Modified Principles: nenhum
Modified Sections:
  - Stack adotada › Deploy: VPS com Docker Compose em produção, prévias e demais ambientes (antes: Vercel em
    produção e na `qa`).
  - Processos em background: rodam no próprio processo Node do app (`setInterval` no `instrumentation.ts` ou
    tarefa solta do processo por helper único), com estado persistido no MongoDB; a variante Vercel deixa de ser
    exigida.
  - Práticas proibidas: sai "processo em background sem variante equivalente para a Vercel"; entra "trabalho em
    background sem estado persistido ou sem reconciliação depois de reinício".
Added Sections: nenhuma
Removed Sections: nenhuma
Motivação: ZC-55 (#116) — o turno do Agente Assistente passa a rodar solto no processo, independente da conexão;
  decisão do dono: a produção é a VPS e as referências à Vercel saem dos guias.
Templates Requiring Updates: `AGENTS.md` (seções 2, 5, 7 e checklist 13), `aicontext/use-diretrizes-do-projeto.md`
  (decisões 6 e 9) e `aicontext/modules/assistant.md`, atualizados na mesma mudança.
Follow-up TODOs: o `vercel.json` (deploy e crons) e as rotas de tick continuam no repositório como legado, sem
  garantia de comportamento; removê-los é decisão à parte do dono.

Histórico anterior: 4.0.0 → 4.1.0 (MINOR) — Princípio VI ampliado, vários números de WhatsApp por empresa (ZC-37);
3.1.0 → 4.0.0 (MAJOR) — Princípio VI redefinido (canal WhatsApp direto na Meta,
ZC-4) e seção "Processos em background" ampliada com o motor de disparo de campanhas; 3.0.0 → 3.1.0 (MINOR) — escopos generalizados do `@nandobfer/perfix` no
Princípio III e produto renomeado; 2.1.0 → 3.0.0 (MAJOR) — Princípio VI redefinido, integração externa de
WhatsApp removida; 2.0.0 → 2.1.0 (MINOR) — branch `qa` com deploy automático na Vercel;
1.2.0 → 2.0.0 (MAJOR) — removida a regra de incrementar a versão em `package.json` a cada
commit; 1.1.0 → 1.2.0 (MINOR) — canais privados globais, stack adotada e processos em
background com variante Vercel.
==================
-->

# Zaturno CRM Constitution

## Core Principles

### I. TypeScript Estrito e Segurança de Tipos (NON-NEGOTIABLE)

- TypeScript 5 em modo `strict` MUST ser usado em todo o código; arquivos `.js` são proibidos em `src/`.
- O tipo `any` é PROIBIDO salvo justificativa explícita registrada no código e aprovada em review.
- `@ts-ignore` é PROIBIDO, exceto quando exigido por limitação de biblioteca externa, com
  comentário justificando.
- Parâmetros, retornos e props de componentes MUST ser tipados explicitamente.
- Payloads de API, documentos do banco e contratos externos MUST ter tipos/schemas dedicados;
  quando houver schema Zod, o tipo MUST ser derivado dele (sem duplicar contrato à mão).

**Rationale**: tipagem forte evita erros em runtime, permite refatoração segura e documenta o
sistema. O CRM concentra dados de várias empresas no mesmo banco — um erro de tipo em filtros ou
contratos tem impacto direto em dados de clientes.

### II. Arquitetura por Responsabilidade e Componentes

- Separação obrigatória de camadas:
  - `src/app`: rotas, páginas, layouts e route handlers do Next.js;
  - `src/features`: regras e fluxos de negócio (serviços, hooks, schemas, tipos da feature);
  - componentes de UI compartilhados reutilizam Shadcn/ui antes de criar novos.
- Componentes React MUST ter responsabilidade única e NÃO conter regra de negócio complexa;
  lógica MUST ser extraída para hooks (`use*`), serviços ou utilitários da feature.
- Componentes SHOULD NOT exceder 200 linhas; ao se aproximar do limite, decompor.
- Prop drilling profundo MUST ser evitado (Context, composição ou TanStack Query).
- Organização por pasta de feature, com hooks, tipos e utilitários colocalizados.

**Rationale**: separação clara permite desenvolvimento paralelo, testes focados e navegação
previsível por humanos e agentes de IA.

### III. Multi-Empresa por Slug, Simples e Isolado (NON-NEGOTIABLE)

- O projeto é um único app com um único domínio; cada empresa é identificada por um `slug`
  próprio na URL, resolvido em runtime.
- Toda leitura e mutação de dados de negócio MUST ser filtrada pelo `companyId` da empresa
  resolvida no slug, e o usuário MUST ter acesso a essa empresa.
- Slug inexistente ou usuário sem acesso MUST resultar na mesma página 404 genérica (não revelar
  se a empresa existe).
- Trocar de empresa é navegar para outro slug; a sessão MUST NOT ficar presa a uma empresa.
- Empresas têm filiais. Usuários são vinculados a empresas e, opcionalmente, a filiais de cada
  empresa. Cargos são globais e MAY restringir escopos definidos pelo CRM (mesmo modelo do Smart
  Desk, generalizado no `@nandobfer/perfix`): `empresa` (sem a restrição, o cargo acessa todas
  as empresas ativas; com ela, só as vinculadas ao usuário), `filial` (filiais vinculadas ao
  usuário na empresa acessada; exige `empresa`) e `carteira` (itens próprios e sem responsável).
  A restrição vence entre cargos; com restrição e sem valores, o escopo MUST ser vazio, nunca
  global. Ordem de verificação: autenticação → acesso à empresa (404) → permissão (403) →
  escopos.
- Identidade visual (cores, logo) é configuração da empresa e MUST ser aplicada a partir do
  cadastro da empresa, nunca hardcoded.
- Vocabulário oficial: "empresa", `companyId`, coleção `companies`. O termo "tenant" e cerimônias
  de multitenancy (repositório com contexto obrigatório, `$jsonSchema` no banco, suítes dedicadas
  a vazamento) MUST NOT ser introduzidos sem emenda a esta constituição.
- Antes de criar ou alterar recurso, tela ou API, MUST-se avaliar quem pode acessá-lo dentro da
  empresa; se o recurso exigir controle por perfil ainda não mapeado, perguntar ao usuário se o
  permissionamento entra no plano.

**Rationale**: o CRM multiplica uma mesma base para várias empresas no mesmo banco. O isolamento
por `companyId` é inegociável, mas deve permanecer simples e explícito, sem camadas de
infraestrutura que o time decidiu não adotar.

### IV. Experiência do Usuário, Animações e Tempo Real (NON-NEGOTIABLE)

- A experiência do usuário é prioridade do produto.
- Toda transição de estado perceptível (entrada/saída de elementos, troca de abas, listas e
  reordenação, cards, diálogos, feedback de sucesso/erro, números que mudam) MUST ser animada
  quando adequado, **exclusivamente com Framer Motion**; animações MUST ser curtas, não bloquear a
  interação e respeitar `prefers-reduced-motion`.
- Mutações com efeito visual imediato (arrastar card, enviar mensagem, atribuir) MUST usar
  resposta otimista com reversão animada em caso de falha.
- Dados compartilhados entre usuários (mensagens, status de entrega, não lidas, funil) MUST
  atualizar em tempo real via **Pusher**, com eventos disparados apenas pelo servidor.
- Canais de tempo real MUST ser privados. Dados de uma empresa usam canais por empresa
  (`private-company-{companyId}-...`), autorizados pela resolução da empresa, pela permissão e
  pelo escopo de filial. Recursos globais, que não pertencem a uma empresa (ex.: integrações),
  MAY usar canais privados globais (ex.: `private-integration-{id}`), autorizados pela permissão
  correspondente. Dado de empresa MUST NOT trafegar em canal global.
- Feedback de ações MUST usar toasts do **sonner**.
- Recursos fora do escopo atual que aparecem na interface MUST ser marcados como "Em
  desenvolvimento", sem dados simulados nem controles que pareçam funcionar.
- A aplicação MUST ser responsiva (desktop, notebook, tablet, mobile) e funcionar nos navegadores
  Chrome, Firefox, Edge, Safari e Opera.
- Mensagens ao usuário, erros acionáveis e estados vazios MUST estar em pt-BR.
- Operações assíncronas acima de 200ms MUST exibir estado de carregamento.
- Estados vazios MUST ter ícone, texto descritivo e ação pertinente.
- Error Boundaries MUST impedir que uma falha derrube a aplicação inteira.
- Toda ação do usuário MUST ter feedback visual imediato (estado de botão, toast).
- Formulários MUST validar em tempo real com mensagens claras (react-hook-form + o mesmo schema
  Zod da API).
- Ações críticas (excluir, disparar campanha, alterar dados de empresa) MUST exigir modal de
  confirmação explícita.

**Rationale**: o CRM é ferramenta de trabalho diário de equipes de marketing e comercial; UX ruim
reduz adoção e gera erros operacionais, como disparos indevidos de campanha. Uma única biblioteca
de animação e um único canal de tempo real mantêm a experiência consistente e testável, como no
Smart Desk.

### V. Auditoria e Observabilidade (NON-NEGOTIABLE)

- Entidades persistidas MUST incluir `createdBy`, `createdAt`, `updatedBy`, `updatedAt`.
- Mutações críticas (campanhas, disparos, contatos, configurações de empresa) MUST registrar
  evento de auditoria com: usuário, empresa, data/hora, tipo de ação e valores antigo/novo.
- Logs de produção MUST ser estruturados (JSON) e erros MUST incluir stack trace e contexto do
  usuário/empresa.
- Eventos de segurança (acesso negado, token inválido) MUST ser registrados.
- Dados de auditoria MUST ser imutáveis.

**Rationale**: campanhas afetam clientes finais das empresas; rastreabilidade completa é
necessária para suporte, disputas e conformidade.

### VI. Integrações Externas por Contrato Oficial

- Integrações externas MUST seguir o contrato oficial do provedor (documentação publicada); nunca
  inventar contrato nem presumir comportamento não documentado.
- WhatsApp (atendimento, templates e disparo/agendamento de campanhas) MUST ser construído dentro
  do produto, falando direto com a Meta (WhatsApp Cloud API, Graph API). Todo envio MUST passar por
  um único ponto (`sendOutbound`), com o adaptador da Meta por trás; nenhuma função de negócio
  escolhe o canal, e o canal em uso é decidido pela integração Meta (nunca por variável de ambiente).
- Cada empresa MUST cadastrar um ou mais números (WABA, identificador do número, token, App ID e App
  Secret, cifrados), cada um ativável; a integração global guarda só o que vale para todas as empresas.
  Não existe número padrão: o número de cada envio MUST ser o da conversa, o da campanha ou o configurado
  no envio sem conversa, e `sendOutbound` MUST receber o número explicitamente. Empresa sem número ativo
  MUST receber falha explícita (`WHATSAPP_NOT_CONFIGURED`) e número desativado
  (`WHATSAPP_NUMBER_INACTIVE`), nunca envio simulado. Número compartilhado entre empresas recebe a
  mensagem em todas elas.
- O webhook da Meta MUST validar a assinatura (`X-Hub-Signature-256`) antes de processar e MUST
  responder 200 a evento de número não cadastrado. Segredos (token, App Secret, PIN) MUST NOT voltar
  em resposta, tela, log ou auditoria.
- Botões no WhatsApp MUST usar `interactive_buttons` com `buttons: Array<{id, title}>`; nunca
  forçar "list message" — a apresentação é decidida pelo canal de envio.
- URLs e tokens de integração MUST vir do ambiente ou do cadastro cifrado das integrações; nunca
  versionados.

**Rationale**: contratos oficiais evitam divergência silenciosa entre sistemas; manter o WhatsApp
no produto elimina a dependência de um sistema externo, e um ponto único de envio permite trocar ou
somar canais sem tocar nas regras de negócio.

### VII. Implementar → Documentar → Testar (NON-NEGOTIABLE)

Toda tarefa de desenvolvimento (feature, fix ou refactor) MUST seguir esta ordem:

1. **Implementar**: classificar como feature ou fix, ler o contexto em `aicontext/`, avaliar
   acesso/permissão (Princípio III) e implementar seguindo esta constituição.
2. **Documentar em `aicontext/`**: feature nova → nova entrada (comportamento, entradas, saídas,
   regras); fix que muda comportamento documentado → descrever o comportamento correto; fix
   interno sem mudança observável → não alterar doc; módulo sem doc → criar em
   `aicontext/modules/`. Não documentar módulos não tocados.
3. **Testar com Vitest**: seguir exatamente o padrão existente em `__tests__/`; feature → caminho
   feliz + ao menos um caso de borda; fix → ao menos um teste de regressão que falharia com o bug.

Uma tarefa MUST NOT ser considerada concluída com documentação ou testes pendentes sem
justificativa explícita.

**Rationale**: documentação e testes feitos junto com o código mantêm o conhecimento do domínio
acessível a humanos e agentes e impedem regressões.

## Stack Tecnológica e Restrições

### Stack adotada

Base padrão do projeto. Novas bibliotecas MAY ser adicionadas quando necessárias, desde que não
dupliquem a função de uma já adotada (outra de animação, toast, ícones, datas, drag-and-drop,
formulários ou tempo real).

- **Aplicação**: app Next.js único (sem monorepo), gerenciado com pnpm
- **Framework**: Next.js 16+ com React 19+
- **Linguagem**: TypeScript 5+ em modo strict
- **UI**: Tailwind CSS 4+ com Shadcn/ui e Radix
- **Autenticação**: Auth.js v5 com sessão JWT (e-mail e senha + Google pela integração Autenticação),
  conta = perfil `users` (`authId = String(_id)`), senha com bcryptjs (ver `docs/todo-auth.md`)
- **Banco**: MongoDB com Mongoose (conectar antes de usar)
- **Estado de servidor**: TanStack Query; estado local via Context + hooks
- **Validação**: Zod em todos os payloads de API
- **Formulários**: react-hook-form + `@hookform/resolvers` (Zod)
- **Animações**: Framer Motion
- **Arrastar e soltar**: dnd-kit
- **Virtualização**: TanStack Virtual
- **Tempo real**: Pusher (`pusher` no servidor, `pusher-js` no cliente)
- **Toasts**: sonner
- **Ícones**: lucide-react
- **Datas**: date-fns
- **HTTP no cliente**: axios do projeto
- **Logging**: Pino (JSON estruturado)
- **Storage de arquivos** (ex.: logos): S3 compatível
- **Planilhas** (importação/exportação): xlsx + react-dropzone
- **Testes**: Vitest + React Testing Library
- **Deploy**: VPS com Docker Compose (`docker-compose.yml`) em produção, prévias e demais ambientes.
  Ambiente na Vercel não é suportado (o `vercel.json` fica como legado, sem garantia).

### APIs

- Rotas ficam em `src/app/api`, protegidas pela autenticação do projeto (Auth.js), com payload validado por Zod e respostas
  padronizadas (`ApiResponse` / `PaginatedResponse`).
- Endpoints públicos autenticados apenas por token MUST ter especificação OpenAPI atualizada no
  mesmo commit em que forem criados, alterados ou removidos, gerada a partir dos mesmos schemas Zod.

### Processos em background

- Trabalho em background MAY rodar no próprio processo Node do app (produção em VPS): relógio por
  `setInterval` iniciado no `instrumentation.ts` (ex.: agendador interno das integrações) ou tarefa
  solta do processo disparada por um helper único com tratamento de erro (ex.: turno do Agente
  Assistente, ZC-55).
- O estado "em andamento" MUST ficar persistido no MongoDB, com execução exclusiva por lease ou
  reivindicação atômica, e MUST ser reconciliado como erro acionável quando não houver processo vivo
  (reinício no meio da execução).
- Disparo de campanhas MUST NOT ser rotina do agendador de rotinas (Administração › Integrações ›
  Crons): tem motor próprio (`features/campaigns/dispatch`), com relógio `setInterval` no
  `instrumentation.ts`, lease por campanha e reserva por destinatário com chave de idempotência.

### Práticas proibidas

- Filas (BullMQ), Valkey/Redis e workers dedicados.
- Trabalho em background sem estado persistido ou sem reconciliação depois de reinício.
- Monorepo ou múltiplos apps/domínios por empresa.
- Animações com CSS/JS manual quando o Framer Motion atende; biblioteca que duplique a função de
  uma já adotada.
- Disparar eventos de tempo real a partir do cliente, aceitar `companyId` do cliente na
  autorização de canais ou publicar dado de empresa em canal global.
- `var`, `==` e `!=`; manipulação direta de DOM (usar refs).
- Funções nomeadas em vez de arrow functions (exceto métodos de classe).
- Funções inline em props JSX de componentes otimizados.
- Executar build (`pnpm build`, `next build` ou equivalentes) sem solicitação explícita do
  usuário; validar com TypeScript, ESLint e Vitest.

### Estilo de código

- Variáveis em camelCase, componentes em PascalCase, constantes em UPPER_SNAKE_CASE.
- Arquivos de componente em PascalCase; utilitários em kebab-case.

## Fluxo de Desenvolvimento e Quality Gates

### Definition of Ready / Done

- **Ready**: valor de negócio explícito, critérios de aceite claros, dependências identificadas
  (incluindo capacidades ainda em desenvolvimento, como o canal WhatsApp), dados de entrada conhecidos.
- **Done**: critérios de aceite atendidos, código revisado, testes Vitest passando, `aicontext/`
  atualizado quando aplicável, auditoria implementada nas mutações críticas, filtro por
  `companyId` verificado.

### Code review

- Toda mudança MUST passar por revisão antes do merge.
- Revisores MUST verificar: tipagem (sem `any`), tamanho e responsabilidade dos componentes,
  isolamento por empresa, auditoria, tratamento de erro/loading e uso do contrato oficial em
  integrações.

### Testes

- Regras de negócio críticas MUST ter testes unitários; hooks MUST ser testados com React
  Testing Library.
- Testes MUST focar em comportamento e regra de negócio, não em detalhes de implementação.
- O setup do Vitest NÃO carrega `@testing-library/jest-dom`; usar APIs nativas do DOM com
  matchers nativos.
- Mocks apenas do necessário, preservando independência entre casos.

### Performance

- Lighthouse Performance MUST ser ≥ 80 em builds de produção; FCP < 1.5s; TTI < 3.5s.
- Listas com mais de 50 itens MUST usar virtualização; consultas MUST usar índices adequados
  (incluindo `companyId`).
- Nenhum bundle SHOULD exceder 250KB (gzip).

### Git, versionamento e issues

- Issues vivem no GitHub.
- Commits originados de issue MUST terminar o título com `(#<número>)`; `Closes #<número>` no
  corpo é complementar e não substitui o sufixo.
- Em `git worktree`: copiar o `.env` do repositório principal; NUNCA criar symlink de
  `node_modules` — rodar `pnpm install` no worktree.

## Governance

Esta constituição prevalece sobre qualquer outra prática ou guia do projeto. `AGENTS.md` e
`aicontext/` são guias operacionais de runtime e MUST permanecer consistentes com ela.

Emendas exigem:

1. Justificativa documentada da mudança;
2. Aprovação do responsável técnico do projeto;
3. Plano de migração do código existente quando a mudança for incompatível;
4. Incremento de versão semântica:
   - **MAJOR**: remoção ou redefinição incompatível de princípios;
   - **MINOR**: novo princípio/seção ou orientação materialmente ampliada;
   - **PATCH**: esclarecimentos e ajustes de redação sem mudança semântica.

### Conformidade

- Todo plano (`/speckit.plan`) e todo PR MUST verificar conformidade com esta constituição.
- Complexidade adicional MUST ser justificada por escrito.
- Desvios exigem aprovação explícita e registro como dívida técnica.

### Revisão

- A constituição MUST ser revisada trimestralmente.
- Retrospectivas SHOULD apontar lacunas ou ambiguidades; violações recorrentes MUST ser
  analisadas.

**Version**: 5.0.0 | **Ratified**: 2026-09-25 | **Last Amended**: 2026-11-26
