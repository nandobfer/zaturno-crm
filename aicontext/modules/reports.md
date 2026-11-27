# Relatórios em PDF (ZC-30)

O Agente Assistente (e qualquer cliente MCP) gera, a pedido da pessoa, um relatório em PDF com a identidade visual do
produto. O arquivo fica guardado na pasta da empresa e aparece na conversa como um **cartão de arquivo** com o botão
**Baixar** — sem link no texto do agente.

Código: `src/features/reports` (constantes, schemas, construtores, serviços e documento), rotas em
`src/app/api/[slug]/reports`, ferramenta em `src/features/mcp/tools/relatorios.ts`, cartão em
`src/features/assistant/components/chat/AssistantFileCard.tsx`.

## Ferramenta `relatorio_pdf_gerar`

- Catálogo único `MCP_TOOLS` (MCP e assistente, sem código próprio no assistente). Domínio `relatorios`
  ("Relatórios em PDF"; passo do chat: "Montando o relatório").
- `risco: "read"` (não altera dado de negócio; confirmação desligada por padrão) e `permissoes: []` — o bloqueio é por
  tipo, na rota (ver Permissões). Uma permissão fixa esconderia o `personalizado` de quem não vê dashboard.
- Entrada (achatada para o modelo, revalidada pela rota com a união discriminada `reportPdfRequestSchema`):
  `relatorio` (tipo), `titulo`, `pedido` (texto da pessoa, só vai para o cabeçalho), filtros do tipo e, no
  `personalizado`, `periodoDescricao` e `secoes`.
- Resposta da rota: `{ relatorio: { tipo, titulo, periodo, resumo, avisos[] }, arquivo: { id, nome, tamanho, paginas,
  contentType, url } }`. A `url` é assinada e curta (10 min), para o MCP, que não tem cartão.

### Tipos

| Tipo | Fonte (mesmo serviço da tela) | Permissão |
| --- | --- | --- |
| `meu_dia` | `dashboard/services/my-day` | `dashboard.view` |
| `meus_resultados` | `my-results` | `dashboard.view` |
| `time` | `team` | `dashboard.team` |
| `resultados` | `results` | `dashboard.results` |
| `base` | `base-and-campaigns` (`base`) | `dashboard.base` |
| `campanhas` | `campaigns-dashboard` | `dashboard.campaigns` |
| `relatorio_campanha` | `campaign-report` (ranking só com `dashboard.ranking`, como no DTO) | `dashboard.campaign_report` |
| `agente_vendedor` | `sales-agent-dashboard` | `sales_agent.view` |
| `classificador_oportunidades` | `listOpportunities`, paginado até 2.000 linhas ("Mostrando N de M"); os indicadores vêm dos `totais` do serviço (filtro inteiro) | `classificador.opportunities` |
| `classificador_resultados` | `getIndicationResults` | `classificador.results` |
| `personalizado` | seções montadas pelo agente com dados já consultados | só o acesso à empresa |

- As seções que citam etapa (`time`, `resultados`, `relatorio_campanha`) recebem do quadro da empresa o nome de
  cada coluna (`getFunnelBoard` → chave/nome), então uma coluna renomeada ou criada na ZC-29 aparece no PDF com o
  nome configurado; coluna desconhecida cai na chave.
- Os filtros reaproveitam os schemas das rotas (`dashboardQuerySchema`, `campaignReportQuerySchema`,
  `salesAgentDashboardQuerySchema`, `opportunitiesQuerySchema`, `resultsQuerySchema`), com os mesmos padrões: o mesmo
  filtro dá o mesmo número da tela. Os construtores (`builders/`) só convertem o DTO, sem recalcular.
- Filtros no cabeçalho com nomes legíveis (filiais, campanhas, regionais, vendedores), lidos sempre da empresa
  resolvida (vendedores pelos membros da empresa; id de fora vira "não encontrado").
- `personalizado`: até 12 seções; tabelas com até 12 colunas e 500 linhas; até 24 indicadores; texto até 4.000
  caracteres. Seções `indicadores`, `tabela` e `texto`. **A linha de total é calculada pelo servidor** (colunas
  `totalizar` de número, moeda ou quantidade); o modelo nunca informa total. O rodapé diz "Montado pelo assistente com
  dados consultados na conversa".

## Rotas

- `POST /api/{slug}/reports/pdf` (`withCompanyRoute`): 404 da empresa → Zod (400) → permissão do tipo (403
  `FORBIDDEN`, "Seu perfil não permite gerar esse relatório.") → dados → identidade → render em memória → upload em
  `companies/{companyId}/reports/{id}/{arquivo}.pdf` → registro `report_files` → auditoria `RelatorioPdf` (`CRIAR`, com
  tipo, título, período, filtros, tamanho, páginas, sha256 e origem; nunca os dados do relatório) → log Pino com a
  empresa. Falha no storage: 503 `REPORT_STORAGE_UNAVAILABLE`.
- `GET /api/{slug}/reports/{id}/pdf?download=1` → `{ url }` assinada. Busca por empresa **e** dono (`userId`): de outra
  pessoa ou de outra empresa é 404; quem perdeu a permissão do tipo recebe 403. Não é espelhada no MCP (o guarda
  `/pdf$` do registro só abre exceção para a geração).
- `report_files`: `companyId`, `userId`, `tipo`, `titulo`, `filtros`, `periodo`, `arquivo { key, nome, size, sha256,
  paginas }`, `origem` (`assistente`, `mcp` ou `interface`, pela origem do principal), `createdAt`. Sem expiração nesta
  fase e sem tela de histórico.

## Identidade visual

- **Cores do tema da empresa**: `brandFromColor(cores.primaria).light.bold` (contraste AA com texto branco) nos títulos,
  cabeçalho das tabelas, cartões, fios e rodapé; a secundária válida vira o detalhe (fio sob o título e linha de total).
  Cor inválida → primária da integração Tema (`derivePlatformTheme`). Nenhuma cor de marca fixa no código. Decisão do
  plano aprovado (v1): o relatório usa a cor ajustada do tema (a mesma que a tela mostra), e não a cor crua de
  `pdfBrandColor` da proposta e da cotação; alinhar esses dois PDFs à mesma regra fica fora desta entrega.
- Base visual comum com a proposta: `src/lib/pdf/base-styles.ts` (neutros, Helvetica, margens A4).
- Primeira página: **capa da empresa** em 3:1, no enquadramento do hub (`focoX`/`focoY`); **logo da empresa** à
  esquerda (sem logo: o nome em destaque na cor do tema) e **logo com nome do Zaturno** para fundo claro à direita
  (`logoNomeClaro` enviado → `logoNome` enviado escurecido → padrão de fábrica `public/brand/zaturno-logo-nome-escuro.webp`,
  rastreado pelo `outputFileTracingIncludes`). Depois: título com fio, período, filtros, "Gerado em dd/MM/yyyy HH:mm
  (Brasília) por {nome}" e o pedido.
- Páginas seguintes: cabeçalho compacto fixo com os dois logos e o título. Rodapé fixo: "{Empresa} · Gerado pelo
  Zaturno" e "Página X de Y".
- Imagens convertidas pelo **sharp** (o `@react-pdf/renderer` só desenha PNG/JPG; logos podem ser SVG/WEBP).
- Fontes padrão do pdfkit (Helvetica): carregadas por `createRequire`, que o build com Webpack não rastreia. Ficam
  no standalone pelo `outputFileTracingIncludes` de todas as rotas de `PDF_ROUTES` (`next.config.ts`: relatórios,
  propostas, cotações, assistente, MCP, webhooks do WhatsApp e simulador do Agente Vendedor), e o runner do
  `Dockerfile` roda `scripts/check-pdf-render.mjs`: confere os arquivos do pdfkit (entradas, as 14 fontes `.cjs` e
  `chunks/`) e gera um PDF com Helvetica e Helvetica-Bold pelo `js/pdfkit.node.mjs` vizinho do `@react-pdf/renderer`
  no `.pnpm` do standalone; depois gera um `Document` mínimo pelo próprio `@react-pdf/renderer` do `.pnpm` (com o
  `react` vizinho dele). Sem as fontes ou sem o renderer, a imagem não é gerada (ZC-60) e o deploy falha. O CI não
  builda a imagem: a verificação roda no build do deploy. Rota nova que gera PDF entra em `PDF_ROUTES`.
- Fallbacks: imagem ausente ou ilegível nunca quebra o PDF; vira aviso em `avisos[]` (que o agente repassa) e `warn`
  no log com a empresa: sem logo, logo ilegível, capa ilegível, logo do Zaturno ilegível.

## Cartão no chat

- O executor (`CallOutcome.data`) devolve o payload cru; `runAppTool` reconhece o envelope `arquivo` e gera
  `{ id, nome, tamanho, paginas, empresa }` — sem chave do storage nem URL. O texto ao modelo sai sem a `url` e com a
  instrução de não escrever link.
- O passo grava `arquivo` (parte da mensagem e linha `step-end`); o DTO expõe `AssistantStepPart.arquivo`, então o
  cartão volta ao reabrir a conversa. `groupAssistantParts` cria o segmento `file` logo depois da linha de atividade.
- `AssistantFileCard`: ícone, nome, tamanho, páginas e **Baixar** (`useReportDownload` pede a URL à rota autenticada na
  hora do clique, com a empresa gravada no cartão ou a aberta); entrada com Framer Motion (respeita movimento
  reduzido) e toast pt-BR em caso de falha.

## Pendências registradas

- Retenção dos arquivos: sem expiração nesta fase.
- Leiaute do PDF conferido por teste da árvore do documento e render real (`%PDF`); a conferência visual do arquivo
  gerado em leitor de PDF (capa larga, logos muito altos ou muito largos, tabelas com 12 colunas) ainda não foi feita.
- Leiaute do cartão no chat não foi medido na tela renderizada (360 px, 390 px e ≥1024 px).
