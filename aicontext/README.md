# Documentação de Contexto para IA — Zaturno CRM

Esta pasta contém documentação estruturada para desenvolvimento assistido por inteligência
artificial no projeto Zaturno CRM.

O CRM é um **multiplicador de CRM**: cada empresa cadastrada tem o seu próprio CRM, com
identidade visual própria, servido pelo mesmo app, no mesmo domínio e no mesmo banco. A empresa é
selecionada pela URL através do seu identificador (`slug`), por exemplo `/<slug>/campanhas`.

## Índice de Arquivos

### Diretrizes Gerais

**[use-sempre-que-desenvolver.md](./use-sempre-que-desenvolver.md)**
- Regras e princípios fundamentais do projeto
- Empresa pela URL (slug), filtro por `companyId` e 404 genérica
- Nomenclatura e estrutura de arquivos
- Auditoria, logging, tratamento de erros, testes e segurança

### Tema, Componentes e Experiência

**[use-para-atualizar-tema-e-componentes-ui.md](./use-para-atualizar-tema-e-componentes-ui.md)**
- Tema por empresa (cores e logo do cadastro)
- Shadcn/Radix, sonner, lucide-react, date-fns
- Animações com Framer Motion, kanban com dnd-kit, mock em testes
- Formulários, filtros na URL, listas virtualizadas, importação de planilhas

### Navegação e Abas

**[abas-com-caminho-proprio.md](./abas-com-caminho-proprio.md)**
- Toda aba de tela é um segmento do caminho (`/{empresa}/configuracoes/whatsapp`), nunca só estado ou query
- `ScreenTab`, `useTabRoute`, `useGuardedTab`; caminho-base sempre redireciona para a primeira aba visível
- Troca de aba reescreve a entrada do histórico (`replaceState`, ZC-59): o voltar sai da tela; sem remontar a tela (rolagem e formulários preservados)
- Guia por aba no catálogo, com o guia da tela como reserva (`guideRouteChain`)
- Endereços antigos (`?aba=`, `?secao=`) redirecionam; lista de telas convertidas e o que fica fora

### Agentes de IA

**[use-para-ferramentas-dinamicas-de-agentes.md](./use-para-ferramentas-dinamicas-de-agentes.md)**
- Ferramentas sob demanda (ZC-88/ZC-91): lista fixa com núcleo pequeno + `ferramentas_buscar` (com esquema) + ferramenta-proxy `ferramenta_executar`
- Cache de prompt com prefixo estável: instruções estáveis (memórias congeladas), contexto do turno gravado, histórico cortado em blocos e compactado só no corte
- Segurança (filtrar antes de buscar, erro único), MCP externo com conexão sob demanda, métricas por etapa (primeiro trecho, cache lido)
- Guia autossuficiente com checklist de adoção em outro agente ou projeto (núcleo genérico em `src/lib/ai/dynamic-tools`)

### Diretrizes e Decisões Arquiteturais

**[use-diretrizes-do-projeto.md](./use-diretrizes-do-projeto.md)**
- Visão geral da arquitetura do projeto
- Decisões técnicas e suas motivações (autenticação com Auth.js, MongoDB, multi-empresa por slug, permissões,
  canal WhatsApp próprio na Meta, ausência de workers, Vercel/Docker, Framer Motion, Pusher, S3)
- Padrões de segurança, API, UI, testes e documentação
- Checklist de qualidade

## Módulos de Negócio (`modules/`)

| Arquivo | Módulo | Quando consultar |
|---|---|---|
| `modules/telemetry.md` | Telemetria de produção | Umami (navegação e eventos), Prometheus privado, operações medidas e privacidade |
| `modules/permissions.md` | Permissões e autorização | Catálogo, pacote `@nandobfer/perfix`, escopos `filial`/`carteira`, avaliação obrigatória e matriz de guardas UI/API |
| `modules/companies.md` | Empresas, filiais e acesso por slug | Resolução `/[slug]`, 404 genérica, tema/logo da empresa, hub de empresas único (início e cadastro), cadastro de filiais |
| `modules/users-access.md` | Usuários e vínculos | Atribuições em `users.atribuicao`, vínculos empresa/filial, distribuição de cargos, `/api/users/me` |
| `modules/mcp.md` | MCP do Zaturno (ZC-19) | Servidor MCP `/api/mcp` para agentes de IA com token pessoal (`ztn_…`) gerado em Meu perfil › Acesso por agentes (`profile.api_token.view/manage`), ferramentas por domínio espelhando as rotas, escopo do token (leitura/domínios), auditoria com origem `mcp`, limite de uso, documentação do app (`aicontext/`) na imagem |
| `modules/assistant.md` | Agente Assistente (ZC-20) | Assistente de IA no FAB de todas as áreas logadas ("Agente Titania", nome configurável), aba em Integrações › IA, ferramentas do MCP (fonte única) filtradas pelo perfil, confirmações, MCPs externos por perfil, skills, canais próprios no Engramind (global/empresa/pessoa), chat sem termos técnicos com stream NDJSON |
| `modules/company-users.md` | Cadastros da empresa (Empresa, Usuários e Perfis) | Menus `/[slug]/empresa` (nome e identificador pela própria empresa), `/[slug]/usuarios` (convite por e-mail, cadastro já vinculado, editar e remover só o vínculo) e `/[slug]/perfis` (perfis da empresa: clones sincronizados do global, ordem própria, perfil do dono em leitura — ZC-26), perfis por empresa (ZC-17), chaves `company.data.*`/`company.users.*`/`company.roles.*` |
| `modules/clients.md` | Clientes, contatos e memórias | Cadastro, escopos `filial`/`carteira` em clientes, contatos (E.164, principal), contato não identificado, memórias, importação por planilha (fluxo genérico `spreadsheet-import`) |
| `modules/agenda.md` | Tarefas e Agenda | Telas `/[slug]/tarefas` e `/[slug]/agenda`: tarefas (Atrasada derivada, concluir/adiar/cancelar/repassar com histórico), compromissos (Dia/Semana, arrastar reagenda), tipos de compromisso, blocos na ficha, permissões `agenda.own`/`agenda.team` |
| `modules/visits.md` | Visitas e check-in | Opcional por empresa (Configurações › Carteira › Visitas): check-in com localização/foto e raio, check-out com resultado e formulário, próximo passo, visita planejada pela Agenda, ciclo por importância ("Visita vencida"/"Nunca visitado"), rotina `visitas` (lembrete de 4 h e fechamento à meia-noite), fila sem internet, tela `/[slug]/visitas`, histórico na ficha, permissões `visits.*`/`settings.portfolio.visits` |
| `modules/my-day.md` | Meu dia e resumo matinal | Tela `/[slug]/meu-dia` (Compromissos de hoje, Tarefas até hoje, Quem atender hoje com motivos), preferências do vendedor (celular, receber o resumo), Configurações › Carteira › Resumo matinal, rotina `resumo-matinal` (texto ou template), permissões `my_day.view`/`settings.portfolio.morning_summary` |
| `modules/portfolio.md` | Minha carteira | Tela `/[slug]/carteira`: clientes do vendedor em ordem de prioridade, visão Da equipe, Criar/Abrir lead, aba Bolsão com Assumir, selos de cobertura e de devolução, Pedir mais clientes, permissão `clients.portfolio` |
| `modules/portfolios.md` | Carteiras (movimentação da carteira) | Tela `/[slug]/carteiras`: transferência em lote, cobertura temporária, Devolução ao Bolsão (contato, aviso, rotina), pedidos de cliente (Pedir para minha carteira, Pedir mais clientes), Pendências, permissões `portfolios.*` |
| `modules/offers.md` | Produtos e ofertas | Catálogo de produtos (SKU, preço, imagem), ofertas com vários produtos e desconto por produto, telas Produtos (abas Geral/Ofertas) e Ofertas, sobreposição, trava por campanha, preço das ofertas nas cotações, planilhas e API |
| `modules/campaigns.md` | Campanhas | Ciclo de vida e aprovação (autoaprovação, histórico, situação Ativa/Encerrada pelo período), regras e metas, público (situação e frequência de compra, período de compra, faturamento, vendedor, categoria nas regras, lista importada, tirados à mão), filtros em grupos, painel do público (por situação, quanto cada filtro tira) e régua de exclusão, oferta opcional (oferta, produtos avulsos ou sem oferta), plano de envio e limite diário do canal, alocação, custo estimado, template da campanha (lista aprovada, variáveis, cabeçalho de mídia), aprovação e motor de disparo (lease, ritmo, janela, cota de 24 h, pausa automática, tela de envios) |
| `modules/funnel.md` | Funil, cotações e ficha do cliente | Quadro configurável por empresa (criar, renomear, reordenar e excluir colunas, no modelo do quadro do Opex), automações (entrada, resposta e primeira cotação), etapas/transições e justificativa lidas da configuração, ordem dos cards, interesse, atribuição e rodízio, cotações com vários produtos (oferta ou tabela), piso de preço, cancelamento, alerta de crédito e escolha da cotação aceita na conversão, ficha, resposta otimista e tempo real |
| `modules/proposals.md` | Propostas | Modelos de proposta por filial (Configurações › Vendas: imagem, texto com variáveis, validade, pagamento), emissão versionada em PDF a partir da cotação, revalidação de preços da vencida, selos (vencida, desatualizada, cancelada), envio pelo WhatsApp (documento ou template), status de entrega, resposta do cliente (aceita/recusada) |
| `modules/conversations.md` | Atendimento (conversas) | Lista e linha do tempo, guardas do compositor, envio/reenvio, assumir/devolver, opt-out, contato não identificado, SLA e filas |
| `modules/sales-agent.md` | Agente Atendente | Atendimento por IA no WhatsApp (Prospecção/Lead), configuração por empresa (roteiro, fichas, assuntos, oportunidades), base de conhecimento por documentos (leitura pela IA, sugestões, consulta nas conversas), substituto sem estoque, motor e regras fixas, passagem com resumo e cotação montada, memórias do contato, simulador, atuação |
| `modules/engramind.md` | Memórias do Agente Atendente no Engramind | Integração `engramind` (configuração automática, estado, pendências), canais `zaturno/vendedor/global` / `zaturno/empresas/<companyId>` / `…/contatos/<contactId>`, agente único e isolamento pelo servidor, contexto do turno com cache e fallback, fila de pendências, webhook |
| `modules/classificador.md` | Agente Classificador | Classificação da base em classes da empresa (regras fixas), recompra, indicados na campanha (motivos e congelamento), Oportunidades, Resultado das indicações, histórico de compras guardado (`client_purchases`: conversões), subagentes de IA |
| `modules/garimpeiro.md` | Agente Garimpeiro | Prospecção de empresas na web (Exa.ai) por critérios com peso da empresa alvo ideal, no máximo 1 cliente PJ + lead por execução, fila no MongoDB (`garimpeiro_runs`, 3 simultâneos), rotina espelhada nos Crons, desqualificação nativa com motivos (redação e deduplicação), seis limites de plano, rede própria no Engramind |
| `modules/marketing-dashboard.md` | Marketing › Painel | Indicadores, envios e conferência semanal (ZC-102) |
| `modules/marketing.md` | Marketing | Origem publicitária do lead (ZC-93): captura pela Meta, jornada, autorização do contato, prazos globais, privacidade, filtros do funil e ferramentas |
| `modules/marketing-conversions.md` | Marketing › Conversões | Eventos comerciais configuráveis e histórico de conversões (ZC-95): fatos do funil, cotação e agenda, versões, simulação local, rotina, correções e contrato dos destinos |
| `modules/marketing-meta-conversion-leads.md` | Marketing › Formulários da Meta | Devolução de estágios, autorização, teste, ativação e diagnóstico (ZC-101) |
| `modules/marketing-meta-whatsapp.md` | Marketing › Meta Ads — WhatsApp | Resultados de anúncios Click-to-WhatsApp devolvidos à Meta (ZC-100): vínculo, verificação, comprovação do canal, elegibilidade, envio único, resultado incerto e diagnóstico |
| `modules/marketing-meta-web.md` | Marketing › Meta Ads | Formulários dos sites e resultados do CRM devolvidos à Meta (ZC-99): vínculo, verificação, canal, Pixel, sinais do visitante e envio único |
| `modules/marketing-google-ads.md` | Marketing › Google Ads | Contas, vínculos e envio de conversões ao Google Ads (ZC-98): OAuth, simulação, validação, ativação, lotes, resultado incerto e privacidade |
| `modules/marketing-sites.md` | Marketing › Sites e formulários | Recebimento de formulários de sites (ZC-94): cadastro, script público, API por credencial, consentimento e origem na web, botões de WhatsApp com referência (ZC-97), pendências e gerador de links |
| `modules/marketing-lead-ads.md` | Marketing › Formulários da Meta | Meta Lead Ads (ZC-96): conexão de páginas, mapeamento, webhook, fila sem repetição, identificação, distribuição, autorização e recuperação |
| `modules/ai.md` | IA: Provedores de IA e Agentes | "Provedores de IA" (`ai_providers`) e "Agentes" (`ai`) do módulo `/ia` da biblioteca (ZC-75): provedores fixos e customizados, chaveiro com principal, consumo, core de agentes e o que ficou no CRM; lista de fallbacks de provedor/modelo, JEV (decisão estruturada em três faixas; pontos fixos do Agente Atendente e ferramenta `consultar_jev`), usos "Agente Atendente", "Resumo", "Transcrição de áudio" e "Leitura de documentos", memórias globais e da empresa (no Engramind), consumo (custo real do Vercel AI Gateway e saldo de créditos) |
| `modules/alerts.md` | Central de alertas | Sino da barra superior, tela `/[slug]/alertas`, Configurações › Alertas, tipos (Atividade vencida, Lead sem responsável, Proposta sem resposta, Lead parado, Visita atrasada, Sem próxima ação), ciclo por ocorrência (fecha sozinho, reabre, resolver/ignorar), rotina `central-de-alertas` (15 min), permissões `alerts.*`/`settings.alerts.*`, tempo real `alerts-changed` |
| `modules/dashboard.md` | Dashboard | Abas por papel, aba lembrada, filtros na URL, tendência, indicadores de cada aba, privacidade da Diretoria, métricas "Em desenvolvimento" |
| `modules/reports.md` | Relatórios em PDF e planilhas (ZC-30, ZC-89) | Ferramentas `relatorio_pdf_gerar` e `relatorio_planilha_gerar` (XLSX ou CSV; assistente e MCP): tipos prontos sobre os serviços dos dashboards e do Classificador + `personalizado` (qualquer dado consultado pelo agente), permissão por tipo, identidade do PDF (cores do tema da empresa, logo e capa da empresa, logo do Zaturno), regras do XLSX/CSV, `report_files`, download comum só por quem gerou e cartão de arquivo no chat |
| `modules/learning.md` | Aprender — painel de cursos e área dos alunos | Administração › Cursos (`learning.manage`): categorias, cursos e aulas, endereço (slug) editável, vídeo em partes no S3, acesso por empresa E perfil (`canSeeCourse`), grupo Aprender em Perfis, auditoria e tempo real (`private-learning`). Área dos alunos `/aprender`: botão de ajuda, Início, Cursos, Curso, Aula, Meu aprendizado, regras de progresso, `/api/learning/me/**`, auditoria do progresso e canal `private-learning-catalog` |
| `modules/audit.md` | Trilha de auditoria global | Página `/administracao/auditoria`, filtros (Período, Usuários, Ação, Entidade, Empresa/Global), `GET /api/audit-logs` (`audit.view`) |
| `modules/company-plan.md` | Plano da empresa e limites de uso | Plano padrão e plano escolhido (Administração › Empresas), ciclo e janela de 24 h, plano descontinuado, 8 features limitadas e onde bloqueiam (409 `PLAN_LIMIT_REACHED`), Meu plano, página de planos do app, faixa no topo, permissões `company_plan.*`/`companies.plan` (ZC-12) |
| `modules/integrations.md` | Integrações e agendador | Pusher, SMTP, S3, API do CRM, Crons (Docker/Vercel), Provedores de IA e Agentes (módulo `/ia`, ZC-75), Planos e Termos e privacidade (ZC-9), Landing Page (ZC-14), Pagamentos (ZC-23), Guias (ZC-24) |
| `modules/payments.md` | Pagamentos: assinatura dos planos e vagas adicionais | Contrato + adapter AbacatePay (`src/lib/payments`), integração Pagamentos (uma chave por modo, webhook registrado pelo Zaturno), produtos versionados, checkout, `/assinar`, vagas como assinaturas próprias, webhook e efeitos, rotina `pagamentos`, sobreposição do admin, D24 (`criadaPor`), volta depois de entrar (ZC-23) |
| `modules/guides.md` | Guias de primeiros passos por tela | Integração "Guias" versionada (rascunho no servidor, Tornar ativa, reexibir), um guia por padrão de rota, primeira visita por pessoa, guia como sessão do assistente, catálogos de rotas e de elementos `data-guide` (`guideTarget`), realce sem bloqueio, realce pedido pelo agente (`tela_destacar`, linha `client-action`), modo de seleção e prévia, ferramentas `guias_*`, guias de fábrica (ZC-24) |
| `modules/pwa.md` | App instalável no celular (PWA, ZC-49) | Manifest dinâmico pela integração Tema, ícones (192, 512, maskable, apple 180) gerados pelo sharp, `theme-color` pelo tema da pessoa, service worker mínimo (só a página offline; nada de API, sessão ou dado em cache), versão por build + tema, rotas sem sessão fora do `matcher`, margens `safe-area*`, limitações do iOS |
| `modules/landing.md` | Página de apresentação pública | `/` pública (hero, recursos, como funciona, planos, convite final, rodapé), botões pela sessão, fundo de partículas da página inteira (ZC-13), conteúdo pela integração Landing Page (fábrica em `content.ts`, ZC-14), início do app em `/inicio`, `/termos` e `/privacidade` |
| `modules/data-sources.md` | Fontes de dados por empresa | De onde vêm clientes, produtos e ofertas de cada empresa (API de entrada, planilha); regionais e filiais são do cadastro, formato do CRM, motor, vínculo `externo`, capacidades |
| `modules/stock.md` | Estoque por filial | Fonte do estoque (planilha ou API de entrada), saldos por produto e filial, situação (Disponível, Estoque baixo, Sem estoque, Desatualizado, Sem informação), tela Estoque, coluna e aba em Produtos, Consultar estoque, selos na cotação, ofertas e campanhas, cobertura, Agente Atendente e permissões `stock.view`/`stock.import` |
| `modules/unclosed-quotes.md` | Cotações não fechadas | Regra comum (enviada, Perdida ou Vencida, saída do cliente por conversão ou compra mensal), recortes (período, situação, motivo, produto, valor), leitura única e uso no Segmento da campanha, no público pronto e na Lista do funil |
| `modules/audience-presets.md` | Públicos prontos das campanhas | Configurações › Públicos prontos (seis padrão, criar/editar/ativar/reordenar, período relativo), cartões na etapa Segmento com a contagem do dia, disponibilidade por empresa, permissão `settings.audiences.edit` |
| `modules/purchase-history.md` | Histórico de compras por produto | Compras mensais por cliente × produto × filial vindas da planilha ou da API de entrada (`purchase_history`), chave pelo SKU, Demanda prevista da cobertura do estoque e filtro "Compra de produtos" das campanhas, permissão `purchase_history.import` |
| `modules/custom-fields.md` | Campos personalizados | Campos próprios de cada empresa no cliente (definição, valores em `clients.campos`, trava da fonte, aba "Ficha do cliente") |
| `modules/whatsapp.md` | WhatsApp (Meta) | Integração `meta`, número de cada empresa (validação na Meta, registro na Cloud API, PIN, troca/remoção), templates por WABA, `sendOutbound` (idempotência, payload, mídia, classificação de erros), webhook `/api/webhooks/meta` (assinatura, número compartilhado, status), confirmação de leitura |
| `modules/settings.md` | Configurações da empresa | Página `/[slug]/configuracoes` com abas (WhatsApp: número, confirmação de leitura e templates; Fontes de dados, Ficha do cliente, Produtos, Dashboards, Metas, Públicos prontos, Alertas, Carteira, Vendas, Agente Atendente e Agente Classificador); componentes de template do WhatsApp reaproveitados |

Novos módulos ganham um arquivo aqui quando forem
implementados, conforme o fluxo obrigatório do `AGENTS.md`.

## Quando Consultar Cada Arquivo

| Situação | Arquivo a Consultar |
|---|---|
| Regras gerais de desenvolvimento | `use-sempre-que-desenvolver.md` |
| Criar página ou API que opera dados de uma empresa | `use-sempre-que-desenvolver.md`, seção "Empresa pela URL" |
| Entender decisões arquiteturais | `use-diretrizes-do-projeto.md` |
| Criar ou alterar recurso, tela, módulo ou API sujeito a autorização | `modules/permissions.md` |
| Tema, componente, animação, formulário ou lista | `use-para-atualizar-tema-e-componentes-ui.md` |
| Tempo real (Pusher) | `use-sempre-que-desenvolver.md`, seção "Tempo real" |
| Construir tela ou componente | `references/smart-desk` (implementação, somente leitura/cópia; link simbólico local opcional, ignorado pelo git, que pode não existir — nesse caso siga os padrões deste repositório) — ver `AGENTS.md` seção 3, "Referências para construção" |
| Mensageria, atendimento, WhatsApp ou disparo de campanhas | `modules/whatsapp.md`, `modules/conversations.md` e `modules/campaigns.md` (ponto único `src/features/whatsapp/outbound.ts`) |

## Princípios-Chave

1. **Fonte de Verdade**: este aicontext reflete o estado **atual do código**. Quando algo ainda
   não existe, o documento diz explicitamente que é diretriz, não implementação.
2. **Empresa pela URL**: toda leitura e mutação de dados de negócio é filtrada pelo `companyId`
   resolvido do slug; slug inexistente ou sem acesso resulta na mesma 404 genérica.
3. **Vocabulário**: "empresa", `companyId`, coleção `companies`. Não usar "tenant".
4. **Permissões por pacote**: o mecanismo de autorização vem de `@nandobfer/perfix` (mesmo modelo
   do Smart Desk); o CRM só declara as folhas do seu domínio e os adapters.
5. **WhatsApp na Meta**: envio, recebimento, templates e disparo de campanhas falam direto com a
   WhatsApp Cloud API pelo número de cada empresa, sempre por `sendOutbound` (`modules/whatsapp.md`).
6. **Documentação por Contexto**: cada arquivo `use-*` fornece diretrizes para um cenário
   específico; cada arquivo em `modules/` documenta um módulo de negócio.

## Estrutura do Projeto

```
zaturno-crm/
├── AGENTS.md               # Guia normativo para IA
├── aicontext/              # Você está aqui
├── docs/agents/            # Configuração das skills de engenharia
├── src/
│   ├── app/
│   │   ├── [slug]/         # CRM de cada empresa (layout resolve a empresa → 404 genérica)
│   │   ├── (admin)/administracao/  # Administração global (empresas, usuários, cargos, integrações)
│   │   ├── (auth)/         # Entrada e cadastro (Auth.js, ver docs/todo-auth.md)
│   │   └── api/            # API Routes (`/api/[slug]/...` para dados de empresa)
│   ├── components/         # ui (Shadcn), motion, feedback (vazio/erro/em desenvolvimento)
│   ├── features/           # Módulos de negócio (companies, users, integrations, layout, whatsapp...)
│   ├── hooks/              # Hooks genéricos
│   ├── lib/                # auth, db, permissions, pusher, storage, email, integrations, logger
│   ├── instrumentation.ts  # Agendador interno (Docker)
│   └── middleware.ts       # Sessão obrigatória (JWT do Auth.js) fora das rotas públicas
└── __tests__/              # Testes Vitest
```

---

**Mantido por**: Equipe Zaturno
**Última atualização**: 2026-09-26
