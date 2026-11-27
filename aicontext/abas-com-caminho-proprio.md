# Abas com caminho próprio (ZC-27)

Regra do projeto: **toda aba de tela é um segmento do caminho**, nunca só estado do componente nem
parâmetro de query. Com isso a aba pode ser recarregada, compartilhada, voltar/avançar no navegador
e ter **guia de primeiros passos por aba**.

    /acme/configuracoes                    → redireciona para a primeira aba visível
    /acme/configuracoes/whatsapp           → aba WhatsApp
    /acme/configuracoes/whatsapp/templates → sub-aba Templates

## Por que não `?aba=`

`matchGuideRoute` (`features/guides/utils/route-match.ts`) casa o guia pelo caminho. Aba em query
string não tem identidade no caminho: todas as abas de uma tela disputariam o mesmo guia. O catálogo
de guias (`features/guides/catalog/routes.ts`) também é comparado com os `page.tsx` reais por teste.

## Mecanismo único

| Peça | Arquivo | Papel |
|---|---|---|
| `ScreenTab` | `features/layout/tabs/screen-tabs.ts` | `{ id, label, permissoes? }` — `permissoes` com OR; sem elas, a aba é de quem vê a tela. Módulo **puro** (o catálogo de guias lê no servidor). |
| `useTabRoute` | `features/layout/tabs/useTabRoute.ts` | Lê o segmento da aba do caminho, redireciona e navega (ver abaixo). |
| `useGuardedTab` | idem | Troca de aba com confirmação de descarte quando há alterações não salvas (formulários). |
| `[aba]/page.tsx` | `src/app/**` | Uma página por nível de aba. Ela só monta a tela; a aba vem do caminho. |
| `TAB_ROUTE_GROUPS` | `features/guides/catalog/tab-routes.ts` | Expande cada página `[aba]`/`[secao]` nas abas reais no catálogo de guias. |

Comportamento do `useTabRoute` (mesmo em toda tela):

- **Aba visível pedida**: abre. Sem redirecionamento.
- **Caminho-base, aba desconhecida ou sem permissão**: `history.replaceState` (sem entrada no
  histórico) para a aba do parâmetro antigo (`?aba=`, `?secao=`), a preferida (`preferred`, ex.: a
  última aba do Dashboard lembrada no navegador) ou a **primeira visível**. A URL-base nunca fica
  aberta: sempre aponta a aba.
- **Enquanto as permissões carregam** (`visible === null`): não redireciona. A tela mostra esqueleto.
- **Fora da base não redireciona**: só o dono do caminho (pathname igual à base ou abaixo dela) redireciona. O painel
  de uma aba que ainda está montado na animação de saída (`AnimatePresence`) relê o caminho novo, que não é dele, e
  fica quieto — sem isso ele puxaria a URL de volta para a própria aba.
- **Nenhuma aba visível** (`visible` carregado e vazio): não há redirecionamento; a tela mostra um estado vazio em
  pt-BR (Configurações: "Nenhuma configuração disponível"), nunca esqueleto infinito.
- **Trocar de aba**: `history.replaceState(null, …)` — a URL muda, mas a aba **não entra no histórico**
  (ZC-59, a estratégia do Opex, decisão do dono): o voltar/avançar do navegador e do aparelho sai da tela,
  para a tela de onde a pessoa veio, sem percorrer as abas visitadas. Vale para abas e sub-abas, no celular e
  no computador. O estado vai `null` de propósito: o App Router só sincroniza `usePathname` quando o estado
  não traz `__NA` (com `window.history.state` a aba não trocaria na tela); nada precisa de `router.push`.
  A troca passa por `settle` do `NavigationGuardProvider`: com alterações não salvas, a sentinela da proteção
  sai do histórico antes, para a aba antiga não ficar embaixo dela.
- **Sem remontar a tela**: `AppShell` usa `screenKeyOf(pathname)` como chave do `<motion.main>`
  (`features/guides/utils/route-match.ts`), que corta os segmentos de aba. Trocar de aba mantém a
  rolagem e os formulários das outras abas; recarregar ou abrir o link cai na página `[aba]`, que
  monta a mesma tela.
- **Query string**: os parâmetros que não são aba continuam valendo (filtros compartilhados pelas
  abas). `keepQuery` mantém a query ao trocar de aba (Dashboard); por padrão a query fica como está e
  o parâmetro antigo da aba (`legacyParam`) é removido no redirecionamento.

## `useUrlTab` (integrações, perfil)

`features/integrations/components/tabs/useUrlTab.ts` é o adaptador dessas telas sobre `useTabRoute`:
recebe `basePath`, as abas visíveis e a padrão (que é a primeira na ordem quando visível), e devolve
`{ tab, requestTab, pendingTab, confirmDiscard, cancelDiscard }`. Quem grava uma integração passa
`integrationTabBase(def.id)`; o perfil passa `profilePath()`.

## Telas convertidas

| Tela | Caminho | Abas |
|---|---|---|
| Configurações | `/{empresa}/configuracoes/<aba>` | WhatsApp, Fontes de dados, Ficha do cliente, Produtos, Dashboards, Metas, Públicos prontos, Alertas, Carteira, Vendas, Agente Atendente, Agente Classificador |
| Configurações › WhatsApp | `.../whatsapp/<numero\|templates>` | Número da empresa, Templates (só com número) |
| Configurações › Ficha do cliente | `.../ficha/<fonte\|campos\|situacao>` | Campos da fonte (só com fonte), Campos da empresa, Situação de compra |
| Configurações › Produtos | `.../produtos/<condicoes\|campos>` | Condições de pagamento, Atributos do produto |
| Configurações › Agente Atendente | `.../agente/<secao>` | Geral, Qualificação, Conhecimento, Assuntos e passagem, Oportunidades, Memórias, Simulador |
| Configurações › Agente Classificador | `.../classificador/<secao>` | Sinais e pesos, Classes, Recompra, Indicação |
| Dashboard | `/{empresa}/dashboard/<aba>` | Minhas filas, Meus resultados, Time, Resultados, Base, Campanhas, Por campanha, Agente Atendente |
| Minha carteira | `/{empresa}/carteira/<carteira\|bolsao>` | Carteira, Bolsão |
| Carteiras | `/{empresa}/carteiras/<clientes\|coberturas\|pendencias\|bolsao>` | Clientes, Coberturas, Pendências, Bolsão |
| Cadastro da empresa | `/{empresa}/empresa/<dados\|tema\|regionais\|filiais>` | Dados gerais, Tema, Regionais, Filiais |
| Empresa (administração) | `/administracao/empresas/{id}/<aba>` | as quatro acima (empresa nova não tem abas) |
| Ficha do cliente | `/{empresa}/clientes/{id}/<visao-geral\|historico>` | Visão geral, Cotações e propostas |
| Produto | `/{empresa}/produtos/{id}/<geral\|precos\|ofertas\|estoque>` | Geral, Preços, Ofertas, Estoque (só com fonte de estoque) |
| Meu perfil | `/perfil/<dados\|seguranca\|mcp>` | Dados gerais, Segurança, Acesso por agentes (MCP; `profile.api_token.view`) |
| Integrações | `/administracao/integracoes/{id}/<aba>` | IA (Provedores, Agente Atendente, Agente Classificador, Agente Assistente, Resumo, Transcrição, Leitura de documentos), cada provedor (Configuração, Modelos, Consumo), Storage S3 (Geral, Consumo), Engramind (Geral, Rede de memórias) |
| Agente Assistente | `/administracao/integracoes/ai/assistente/<secao>` | Geral, Ferramentas, MCPs, Skills, Memórias |
| Agente Classificador (IA) | `/administracao/integracoes/ai/agente-classificador/<subagente>` | Explicação, Pesos e cortes, Produtos afins |
| Landing Page | `/administracao/integracoes/landing/<parte>` | Seções, Destaque do topo (ZC-61: `destaque`), Início, Recursos, Como funciona, Planos, Convite final, Agente Atendente, Agente Classificador, Agente Assistente, Agente Garimpeiro (ZC-58: `agente-<nome>`), Rodapé, Botões, Buscadores |
| Cursos (administração) | `/administracao/cursos/<cursos\|categorias>` | Cursos, Categorias (segmentos estáticos, porque `[slug]` é a tela do curso) |
| Curso | `/administracao/cursos/{endereco}/<dados\|aulas\|acesso>` | Dados, Aulas, Acesso |
| Perfil (administração) | `/administracao/perfis/{id}/<geral\|permissoes\|membros\|log>` | Geral, Permissões, Membros, Log (as duas últimas só na edição; perfil novo só em `geral`/`permissoes`) |

**Fora do escopo** (não são abas de tela): filtros da mesma lista (situação dos alertas, período do
Dashboard), alternância kanban × lista, modais, assistentes de etapas e o explorador Swagger.

## Endereços antigos

Todo endereço com a aba na query é aceito uma vez e redirecionado para o caminho da aba,
**preservando os demais parâmetros**:

- `/{empresa}/configuracoes?secao=<aba>` → `/{empresa}/configuracoes/<aba>`;
- `?aba=<aba>` nas demais telas (Dashboard, carteiras, cliente, produto, integrações, perfil, cursos);
- `?secao=<secao>` nas seções do Agente Assistente.

Os links internos apontam sempre o caminho novo (`whatsAppSettingsHref`, `templatesTabHref`,
`legacyAgentUrl`, `dashboardPath`, `productPath`, `fulfillHref`, `profilePath`, `settingsPath`).

## Nomes reservados

Segmento estático novo que colide com uma rota dinâmica precisa entrar na lista de reservados:

- `RESERVED_COURSE_SLUGS` (`features/learning/constants.ts`) ganhou `cursos` e `categorias`: são as
  abas da lista de Cursos, e a tela do curso ocupa `[slug]`. Curso antigo gravado com um desses
  endereços continua alcançável: o link do curso sempre leva a aba (`coursePath(slug)` →
  `/administracao/cursos/categorias/dados`), caminho que só casa com a tela do curso; o endereço sem
  aba é a aba da lista. A lista não monta nenhuma aba antes do redirecionamento do caminho-base e
  aceita o antigo `?aba=categorias`.
- Um segmento estático novo de primeiro nível continua exigindo `RESERVED_SLUGS`
  (`lib/companies/reserved-slugs.ts`), como antes.

## Guias por aba

- `TAB_ROUTE_GROUPS` (`features/guides/catalog/tab-routes.ts`) declara, para cada página `[aba]`:
  `pagina` (padrão do arquivo), `base` (caminho da tela), `reserva` (guia da tela, usado quando a aba
  não tem guia próprio), `titulo` e as `abas`. `TAB_GUIDE_ROUTES` expande isso em uma rota por aba no
  catálogo (`/{empresa}/configuracoes/whatsapp`, `/{empresa}/configuracoes/whatsapp/templates`, …).
- **Reserva**: `guideRouteChain(padrao)` devolve `[aba, tela]` (e `[sub-aba, aba, tela]`). O guia da
  tela continua valendo em todas as abas dela, e o guia da aba tem precedência. Um guia de sub-aba
  não substitui o da aba.
- **Elementos destacáveis**: `resolveTarget` usa a mesma cadeia, então os alvos da tela valem em
  todas as abas dela (e os da aba, só nela).
- **Host/player**: `isOnGuideRoute(pathname, rota)` decide se o guia aberto é desta tela; um guia da
  tela não fecha ao trocar de aba.
- O teste `__tests__/features/guides/catalog.test.ts` exige: toda página `[aba]`/`[secao]` tem grupo,
  todo grupo aponta página real, todo `reserva` existe no catálogo e nenhuma rota se repete. Ele
  também confere `screenKeyOf`, que é o que impede a troca de aba de remontar a página.

## Testes

`__tests__/helpers/tab-route.tsx` substitui `next/navigation` nos testes de UI: registra
`history.pushState`/`replaceState` em `tabRouter.push`/`tabRouter.replace` (a troca de aba aparece em
`tabRouter.replace`, como o redirecionamento; `tabRouter.push` é a sentinela e entradas novas), avisa `usePathname` e
`useSearchParams` e deixa `tabRouter.reset('/acme/configuracoes/fontes')` montar a tela já na aba.
`routerPush`/`routerReplace` são as navegações para outra tela.

Toda tela convertida cobre, no seu teste: a aba aberta pelo caminho, o redirecionamento do
caminho-base, o endereço antigo com os parâmetros preservados, a aba sem permissão e a troca de aba
(`tabRouter.replace`, sem entrada nova no histórico, sem remontar).
