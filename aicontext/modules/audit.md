# Trilha de auditoria global

Consulta da coleção capped `audit_logs` (`src/lib/db/models/AuditLog.ts`), gravada por
`recordAudit`/`logAuditAction` (`src/lib/audit/record.ts`). Cópia adaptada da tela
`audit-logs` do Smart Desk.

## Página `/administracao/auditoria`

- `src/app/(admin)/administracao/auditoria/page.tsx` → `AuditLogList` (`src/features/audit/components/`).
- Cabeçalho + cartão de filtros (`ListFilters`) + tabela (`CadastroTableCard`) com colunas Ação,
  Entidade, ID do documento (copiável), Usuário, Empresa (nome ou "Global"), Data/Hora (date-fns
  pt-BR) e Visualizar.
- Celular (ZC-57): abaixo de 768 px (`WIDE_LIST_QUERY` + `useMediaQuery`) a tabela vira cards (`AuditLogCards`): ação,
  origem e entidade no topo com Visualizar, o ID com o copiar **sempre visível** (no toque não há hover) e
  Usuário/Empresa/Data-hora em lista. Durante a hidratação (largura desconhecida) fica o esqueleto. O rodapé da
  paginação quebra de linha.
- Estados: skeleton (`CadastroTableSkeleton`), erro com "Tentar novamente", vazio (mensagem distinta
  quando há filtros). Linhas entram com `listContainer`/`listItem` (Framer Motion).
- Paginação no servidor, 10 por página (`AUDIT_PAGE_SIZE`); trocar filtro volta para a página 1.
- "Visualizar" abre `AuditLogDetailModal`: dados básicos e diff JSON `dadosAnteriores` × `dadosNovos`.

## Ações e entidades do Aprender

O painel de cursos (`learning.md`) registra eventos globais (sem empresa) nas entidades `CursoAprender`,
`AulaAprender` e `CategoriaAprender`. Para ele a trilha ganhou as ações `PUBLICAR`, `ARQUIVAR` e `RESTAURAR`
(`ACOES_AUDITORIA` no model e `AUDIT_ACTIONS` na interface).

A área dos alunos (`learning.md`, "Aprender — área dos alunos") registra o **progresso** na entidade `ProgressoAprender`
("Progresso do Aprender", sem empresa; `entidadeId` = id da aula, ou o do usuário no recomeço) com as ações
`INICIAR` (a primeira parte assistida de uma aula), `CONCLUIR` (`dadosNovos.origem` = `manual` ou `automatica`) e
`RECOMECAR` (`dadosNovos.aulasApagadas`). "Desmarcar conclusão" e as gravações de posição **não** são auditadas
(só log Pino).

## Plano da empresa (ZC-12)

A troca do plano de uma empresa (manual pela administração, mudança do plano padrão, plano descontinuado/reativado ou
ajuste automático na leitura) registra a entidade `PlanoEmpresa` ("Plano da empresa", com empresa; `entidadeId` = id da
empresa) com a ação `ATUALIZAR`; o ajuste automático grava `userId: "system"` e `dadosNovos.motivo`. A gravação dos
planos continua em `PlanosPlataforma`/`ATUALIZAR` (agora com os limiares) — `modules/company-plan.md`.

## Guias de primeiros passos (ZC-24)

Entidades `GuiaPrimeirosPassos` ("Guia de primeiros passos", global) e `DestaqueTela` ("Destaque na tela", com a
empresa aberta quando há). Ações novas: `ATIVAR`, `DESATIVAR`, `ATIVAR_VERSAO` ("Tornar ativa", de/para) e `DESTACAR`
(realce pedido pelo agente); o guia usa também `CRIAR`, `ATUALIZAR` (rascunho), `PUBLICAR`, `ARQUIVAR` e `RESTAURAR`.
O antes/depois vai resumido (versão, título, passos, elementos, `reexibir`, notas). Origem `mcp`/`assistente` como nas
demais — `modules/guides.md`.

## Filtros (na URL, `useUrlFilters`)

| Parâmetro URL | Filtro | Origem das opções |
|---|---|---|
| `de`, `ate` (`yyyy-MM-dd`) | Período (`PresetDateRangeFilter`) | enviado à API como início/fim do dia local em ISO |
| `usuarios` | Usuários | `useAdminUsers` (`/api/users`; exige `users.view` — sem ela a lista fica vazia) |
| `acoes` | Ação | `AUDIT_ACTIONS` (espelho client-safe de `ACOES_AUDITORIA`) |
| `entidades` | Entidade | `AUDIT_ENTITY_CONFIG` (`src/features/audit/constants.ts`) — ao registrar nova entidade, adicione-a aqui |
| `empresas` | Empresa | `useCompanies` + opção "Global" (`AUDIT_GLOBAL_COMPANY = "global"`) |

OR dentro de cada filtro, AND entre filtros.

## API `GET /api/audit-logs`

- Rota global (`withAuthRoute`), permissão **`audit.view`** (403 sem ela, 401 sem sessão).
- Query validada por `auditLogQuerySchema` (`src/features/audit/schemas.ts`): `page` (≥1),
  `limit` (1–100, padrão 10), `de`, `ate` (datas), `usuarios`, `acao`, `entidade`, `empresa`
  (CSV ou parâmetro repetido). `empresa` aceita ids de empresa e o literal `global`, que vira
  `companyId: null` na consulta. Valor inválido → 400 `VALIDATION_ERROR`.
- Serviço `listAuditLogs` (`src/features/audit/services/audit-log-service.ts`): ordena por
  `timestamp` desc, resolve `usuarioNome` (`User.nome`) e `empresaNome` (`Company.nome`).
- `origem=mcp` ou `origem=assistente` (opcional): só as ações feitas por agentes pelo MCP (`origem.canal = "mcp"`) ou
  pelo Agente Assistente (`origem.canal = "assistente"`, ZC-20).
- Resposta: `ApiResponse<{ items: AuditLogDto[], total, page, limit }>`.

## Origem MCP (ZC-19)

Ação feita por um agente com token pessoal grava `origem: { canal: "mcp", tokenId, tokenPrefixo, ferramenta }` no
`AuditLog` (`recordAudit` lê o contexto do token, `src/lib/auth/token-principal-store.ts`); o usuário continua sendo o
dono do token. O DTO devolve só `{ canal, tokenPrefixo, ferramenta }` (lista de campos permitidos, sem o id do token) e a
tabela e o detalhe mostram o selo **"via MCP · ztn_…"** ao lado da ação. Gerar e revogar o token aparecem na entidade
**Token de agente (MCP)** (`TokenPessoal`, ações `CRIAR`/`EXCLUIR`). Ver `mcp.md`.

Ação feita pelo **Agente Assistente** (ZC-20) grava `origem: { canal: "assistente", sessaoId, ferramenta }` (o usuário
é a pessoa que conversa); o DTO devolve `{ canal, ferramenta }` e a tela mostra o selo **"via Assistente"**. Ver
`assistant.md`.
- É uma visão administrativa **global**: não filtra por empresa da URL; o recorte por empresa é
  apenas o filtro Empresa.
