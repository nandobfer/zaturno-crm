# Relatórios em PDF e planilhas (ZC-30, ZC-89)

O Agente Assistente (e qualquer cliente MCP) gera, a pedido da pessoa, um relatório em PDF com a identidade visual do
produto (ZC-30) ou uma planilha XLSX ou CSV (ZC-89). O arquivo fica guardado na pasta da empresa e aparece na conversa
como um **cartão de arquivo** com o botão **Baixar** — sem link no texto do agente.

Código: `src/features/reports` (constantes, schemas, construtores, serviços, documento do PDF e `spreadsheet/` da
planilha), rotas em `src/app/api/[slug]/reports`, ferramentas em `src/features/mcp/tools/relatorios.ts`, cartão em
`src/features/assistant/components/chat/AssistantFileCard.tsx`. As etapas comuns aos formatos (permissão do tipo, nome,
upload, registro, auditoria, log e URL do download) ficam em `services/report-file-service.ts`.

## Ferramenta `relatorio_pdf_gerar`

- Catálogo único `MCP_TOOLS` (MCP e assistente, sem código próprio no assistente). Domínio `relatorios`
  ("Relatórios e planilhas" desde a ZC-89; passo do chat: "Montando o relatório").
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
- `GET /api/{slug}/reports/{id}/download?download=1` (ZC-89, comum a PDF, XLSX e CSV; substituiu `/reports/{id}/pdf`)
  → `{ url }` assinada, com o nome do arquivo no download. Busca por empresa **e** dono (`userId`): de outra pessoa ou de
  outra empresa é 404; quem perdeu a permissão do tipo recebe 403, e quem perdeu uma das permissões extras gravadas
  no registro (ex.: `dashboard.ranking`, quando o arquivo leva a tabela do ranking) recebe 403 "Seu perfil não
  permite mais baixar esse relatório.". Não é espelhada no MCP (o guarda `/download$` do
  registro barra; só as gerações entram). Não é rota de PDF (só assina a URL), então fica fora de `PDF_ROUTES`.
- `report_files`: `companyId`, `userId`, `tipo`, `formato` (`pdf`, `xlsx` ou `csv`; registro anterior à ZC-89 sem o
  campo é lido como `pdf`), `titulo`, `filtros`, `periodo`, `permissoes` (permissões além da do tipo que as seções QUE ENTRARAM no arquivo
  exigem — marcadas com `exige` na seção —, conferidas a cada download; hoje `dashboard.ranking` quando o PDF, o XLSX
  ou o CSV leva o "Ranking de vendedores"; um CSV de outra tabela não a herda), `arquivo { key, nome, size, sha256, contentType, paginas
  (só PDF), linhas (só planilha) }`, `origem` (`assistente`, `mcp` ou `interface`, pela origem do principal),
  `createdAt`. Sem expiração nesta fase e sem tela de histórico.
- Período personalizado do dashboard (PDF e planilha): o dia `AAAA-MM-DD` de `de`/`ate` vale como o dia de Brasília
  (vira meio-dia de Brasília antes da conversão, como a tela envia), então o relatório cobre os mesmos dias da tela.

## Planilhas XLSX e CSV (ZC-89)

Ferramenta `relatorio_planilha_gerar` (`POST /api/{slug}/reports/spreadsheet`): mesmos tipos, filtros, permissões e
modelo do PDF (`buildReportModel`, mesmos serviços da tela), trocando só a etapa final. Resposta do dono (17/12/2026):
"o agente deve poder criar os documentos de qualquer dado" — o `personalizado` é o caminho para qualquer dado que o
agente consultou em outras ferramentas (clientes, produtos, leads, campanhas...), com limites próprios da planilha. As
dúvidas D1–D5 do plano aprovado (v1, 17/12/2026) seguiram as recomendações abaixo.

- Entrada: a do PDF, mais `formato` (`xlsx` padrão ou `csv`), `colunas` (nomes das colunas mantidas nas tabelas, sem
  acento/caixa; nome desconhecido vira aviso; tabela sem nenhuma coluna pedida sai — D5), `secao` (só CSV: número da
  tabela, a partir de 1) e, no `personalizado`, `de`/`ate` (nome do arquivo e, sem `periodoDescricao`, o período da
  resposta, do registro e da aba "Sobre": "01/11/2026 a 30/11/2026"; datas trocadas valem na ordem certa).
- No `personalizado` da planilha, cada valor precisa combinar com o formato (o PDF mantém o contrato da ZC-30): colunas e
  indicadores numéricos (`numero`, `moeda`, `percentual`, `quantidade`, `minutos`) só aceitam número e `data` só aceita
  `AAAA-MM-DD` (hora opcional). Valor incompatível (ex.: "1500,50" em moeda) é 400 com a célula identificada
  (`Tabela "Vendas", linha 1, coluna "Valor": use número …`, até 5 células por tabela), para o total nunca sair errado.
- A descrição orienta o modelo: "planilha" → XLSX; CSV quando a pessoa pedir ou for importar em outro sistema; oferecer o
  outro formato; dizer nome, formato e período e repassar os avisos.
- Resposta: `{ relatorio: { tipo, titulo, periodo, filtros, resumo, avisos, formato, abas: [{ nome, linhas, colunas }] },
  arquivo: { id, nome, tamanho, paginas: null, formato, contentType, url } }`.
- **Limites** (`PLANILHA_LIMITS`, D2): 5.000 linhas e 40 colunas por tabela, 100 mil células, 12 seções, 100 indicadores
  por seção, célula de texto com até 1.000 caracteres. No `personalizado`, acima disso é 400 com a mensagem para dividir
  o pedido. Nos tipos prontos, as oportunidades do Classificador são lidas até 5.000 (o PDF segue com 2.000) e o corte
  vira observação e aviso ("Mostrando 5.000 de N clientes"); qualquer tabela acima de 5.000 linhas é cortada com aviso.
  Os limites do PDF não mudaram.
- Coluna com formatos mistos (`formatos` por célula na seção): as **metas da campanha** levam valor e realizado crus
  (com centavos), com o formato da meta em cada célula (moeda, percentual ou número); o PDF apresenta como antes e a
  planilha grava números, com a coluna **"Tipo de valor"** ("Reais (R$)", "Percentual (%)", "Número"...) dizendo a
  unidade de cada linha, no XLSX e no CSV — só quando alguma coluna mantida tem unidade por linha (com `colunas` só
  "Meta", a coluna não entra).
- **XLSX** (SheetJS, em memória): uma aba por seção de tabela ou de indicadores (`Indicador | Valor | Período
  anterior`, a última só quando o serviço calcula) e, por último, **"Sobre o relatório"** (`Campo | Valor`: relatório,
  período, filtros legíveis, "Gerado em dd/MM/yyyy HH:mm (Brasília)", gerado por, pedido, "Montado pelo assistente com
  dados consultados na conversa." no `personalizado`, avisos e os textos das seções `texto`). Cabeçalho na linha 1 com
  filtro automático (a linha **Total**, calculada pelo servidor, fica fora do filtro) e largura pelo conteúdo (10 a 60).
  Células: `numero` número sem formato; `quantidade` com até 2 casas, pelo mesmo arredondamento do painel (`#,##0`,
  `#,##0.0` ou `#,##0.00` conforme o valor: 1,25 L aparece 1,25; nos indicadores, que reproduzem o painel, o valor
  gravado também sai arredondado como lá (1,005 L, que o painel mostra 1,01, é gravado e exibido 1,01); nas tabelas
  fica o valor original, para a soma das células bater com a linha Total); `moeda` `"R$" #,##0.00`; `percentual` dividido por 100
  com `0.0%`; `minutos` número com " (min)" no cabeçalho; `data` número de série do dia de Brasília com `dd/mm/yyyy`;
  `texto` texto (nunca fórmula). Sem dado → célula vazia, nunca zero. Abas sem `[]:*?/\`, até 31 caracteres e sem
  repetir (" (2)"). Sem estilos de marca (fora do escopo).
- **CSV** (D1, D3): UTF-8 com BOM, separador `;` (com `,` o Excel pt-BR junta tudo numa coluna, porque lá a vírgula é o
  decimal; o Google Sheets detecta `;`), decimal `,` sem milhar, CRLF, datas `dd/mm/aaaa`, percentual `12,5%`, moeda com
  2 casas e " (R$)" no cabeçalho, aspas (RFC 4180) com `;`, `"`, quebra de linha ou espaço nas pontas, e `'` na frente
  de texto que começa com `=`, `+`, `-`, `@`, tab ou CR (proteção contra fórmula; número negativo não muda). **Uma
  tabela só**, sem linha de total: a de `secao` ou a com mais linhas; as outras viram aviso com o número da seção; sem
  tabela, `Indicador;Valor` com os indicadores; sem tabela nem indicador, 400 pedindo o XLSX. `secao` fora do intervalo:
  400 ("O relatório tem N tabelas; escolha a seção de 1 a N.").
- **Nome do arquivo**: `{assunto}-{período}.{xlsx|csv}` — mês inteiro ou mês corrente até hoje → `2026-11`; um dia →
  o dia; outro intervalo → `2026-10-25-a-2026-11-23`; sem recorte → o dia da geração. O período vem do
  `ReportModel.intervalo` (dias de Brasília). O nome do PDF não mudou (`{assunto}-{dia da geração}.pdf`).
- Registro e auditoria: `report_files` com `formato`/`linhas`; auditoria `RelatorioPlanilha` (`CRIAR`, com tipo,
  formato, título, período, filtros, abas, linhas, tamanho, sha256 e origem; nunca os dados). Falha no storage: 503
  `REPORT_STORAGE_UNAVAILABLE`; falha no registro: 500 e o arquivo enviado é apagado.
- Pendência: abrir os arquivos gerados no Excel pt-BR e no Google Sheets na prévia buildada (rotas do assistente e do
  MCP) e conferir os tipos das células e os acentos.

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
- `AssistantFileCard`: ícone, nome, tamanho, páginas (só PDF), tipo ("PDF", "Planilha XLSX" ou "CSV", pela extensão
  do nome; ícone de planilha nos dois últimos) e **Baixar** (`useReportDownload` pede a URL à rota autenticada
  `/{slug}/reports/{id}/download` a cada clique, com a empresa gravada no cartão ou a aberta, e só abre o arquivo
  quando chega uma URL nova — uma recusa nunca reabre a URL anterior); entrada com Framer Motion (respeita movimento
  reduzido) e toast pt-BR em caso de falha (403: "Seu perfil não permite mais baixar este arquivo.").

## Pendências registradas

- Retenção dos arquivos: sem expiração nesta fase.
- Leiaute do PDF conferido por teste da árvore do documento e render real (`%PDF`); a conferência visual do arquivo
  gerado em leitor de PDF (capa larga, logos muito altos ou muito largos, tabelas com 12 colunas) ainda não foi feita.
- Leiaute do cartão no chat não foi medido na tela renderizada (360 px, 390 px e ≥1024 px).
