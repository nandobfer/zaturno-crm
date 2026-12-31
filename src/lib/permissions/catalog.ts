/**
 * Catálogo de permissões do CRM (folhas do domínio), declarado com `@nandobfer/perfix`.
 *
 * Chaves são por DOMÍNIO, estáveis e com rótulo pt-BR. A folha `view` de cada grupo é exigida
 * pelas demais (normalização automática). `scopes` indica os escopos de dados (definidos em
 * `scopes.ts`) que valem para as folhas do grupo.
 *
 * Para adicionar uma permissão: inclua a folha aqui e, se necessário, o grant em
 * `bootstrap-roles.ts`. Cargos já persistidos não são reescritos pelo bootstrap.
 */

import {
    defineCatalog,
    WILDCARD,
    type LeafKeysOf,
    type NodeIdsOf,
    type PermissionBranchDef,
    type Wildcard,
} from "@nandobfer/perfix"

/** Integrações do CRM (cópia do Smart Desk). `agents` está em desenvolvimento. */
const ACTIVE_INTEGRATIONS = [
    ["pusher", "Pusher"],
    ["smtp", "SMTP"],
    ["storage_s3", "Storage S3"],
    ["crm_api", "API do CRM"],
    ["crons", "Crons"],
    ["meta", "Meta"],
] as const

export const PERMISSION_TREE = [
    {
        id: "dashboard",
        label: "Dashboard",
        viewKey: "dashboard.view",
        scopes: ["filial", "carteira"],
        children: [
            { key: "dashboard.view", label: "Acessar o dashboard (Minhas filas e Meus resultados)" },
            { key: "dashboard.team", label: "Aba Time" },
            { key: "dashboard.results", label: "Aba Resultados" },
            { key: "dashboard.base", label: "Aba Base" },
            { key: "dashboard.campaigns", label: "Aba Campanhas" },
            { key: "dashboard.campaigns.costs", label: "Custo real e retorno das campanhas" },
            { key: "dashboard.campaign_report", label: "Aba Por campanha (relatório de uma campanha)" },
            { key: "dashboard.ranking", label: "Ranking de vendedores (todos os vendedores, só nome e resultado)" },
            { key: "sales_agent.view", label: "Ver a atuação do agente (aba Agente Atendente e o agente nos dashboards de campanha)" },
        ],
    },
    {
        // Meu dia (issue #90): cada bloco segue a permissão e o escopo do grupo de origem (Tarefas e Agenda, Minha carteira).
        id: "meu-dia",
        label: "Meu dia",
        viewKey: "my_day.view",
        children: [{ key: "my_day.view", label: "Ver o Meu dia (compromissos, tarefas e quem atender hoje) e receber o resumo matinal" }],
    },
    {
        // Central de alertas (#166): `filial` = filial do registro de origem; `carteira` = responsável do alerta.
        // Com a carteira sem restrição a pessoa vê também a Equipe (inclusive os alertas sem responsável).
        id: "alertas",
        label: "Alertas",
        viewKey: "alerts.view",
        scopes: ["filial", "carteira"],
        children: [
            { key: "alerts.view", label: "Ver alertas (sino, menu Alertas e tela Alertas)" },
            { key: "alerts.resolve", label: "Marcar alertas como resolvidos e ignorar alertas" },
            { key: "alerts.bulk_ignore", label: "Ignorar alertas em lote (os filtrados de um tipo)" },
        ],
    },
    {
        id: "funil",
        label: "Funil",
        viewKey: "funnel.view",
        scopes: ["filial", "carteira"],
        children: [
            { key: "funnel.view", label: "Visualizar o funil" },
            { key: "funnel.create", label: "Criar leads manualmente" },
            { key: "funnel.import", label: "Importar planilha de leads", sensitive: true },
            { key: "funnel.move", label: "Mover cards entre etapas" },
            { key: "funnel.move_unjustified", label: "Mover etapas sem justificativa (fora da categorização automática)" },
            { key: "funnel.assign", label: "Atribuir responsável" },
            { key: "funnel.assign_bulk", label: "Atribuir em lote" },
            { key: "funnel.round_robin", label: "Distribuir por rodízio" },
            { key: "funnel.mark_lost", label: "Marcar como perdido" },
            { key: "funnel.reopen", label: "Reabrir lead perdido" },
            { key: "funnel.move_bulk", label: "Mover etapa em lote" },
            { key: "funnel.mark_lost_bulk", label: "Marcar como perdido em lote" },
            { key: "funnel.export", label: "Exportar o funil", sensitive: true },
            // ZC-29: criar, renomear, reordenar e excluir colunas e apontar as automações (renomear coluna de sistema é sensível).
            { key: "funnel.columns.edit", label: "Configurar colunas e automações do funil", sensitive: true },
        ],
    },
    {
        id: "clientes",
        label: "Clientes",
        viewKey: "clients.view",
        scopes: ["filial", "carteira"],
        children: [
            { key: "clients.view", label: "Visualizar clientes e contatos" },
            { key: "clients.edit", label: "Cadastrar e editar clientes e contatos" },
            { key: "clients.branch.edit", label: "Alterar a filial do cliente (com motivo)", sensitive: true },
            { key: "clients.import", label: "Importar planilha de clientes" },
            { key: "clients.export", label: "Exportar clientes" },
            { key: "clients.memories", label: "Gerenciar memórias do cliente" },
            { key: "clients.purchases.view", label: "Ver histórico de compras" },
            { key: "clients.credit.view", label: "Ver crédito e títulos do cliente", sensitive: true },
            { key: "clients.portfolio", label: "Ver a Minha carteira" },
            { key: "clients.portfolio.request", label: "Pedir um cliente para a própria carteira (exige Ver o Bolsão)" },
            { key: "clients.portfolio.request_more", label: "Pedir mais clientes ao gerente" },
        ],
    },
    {
        id: "carteiras",
        label: "Carteiras",
        viewKey: "portfolios.view",
        scopes: ["filial"],
        children: [
            { key: "portfolios.view", label: "Ver a tela Carteiras (clientes, coberturas e pendências das filiais)" },
            { key: "portfolios.transfer", label: "Transferir clientes em lote e atribuir clientes do Bolsão" },
            { key: "portfolios.coverage", label: "Criar e encerrar coberturas temporárias de carteira" },
            { key: "portfolios.requests.decide", label: "Aprovar, recusar e atender pedidos de carteira" },
        ],
    },
    {
        id: "agenda",
        label: "Tarefas e Agenda",
        viewKey: "agenda.own",
        scopes: ["filial", "carteira"],
        children: [
            { key: "agenda.own", label: "Usar as próprias Tarefas e Agenda (criar, concluir, adiar, cancelar e reagendar)" },
            { key: "agenda.team", label: "Ver as Tarefas e a Agenda da equipe e repassar para vendedores das filiais do escopo" },
        ],
    },
    {
        id: "visitas",
        label: "Visitas",
        viewKey: "visits.view",
        scopes: ["filial", "carteira"],
        children: [
            { key: "visits.view", label: "Ver as próprias visitas (tela Visitas e histórico na ficha)" },
            { key: "visits.checkin", label: "Fazer check-in e check-out de visitas" },
            { key: "visits.team", label: "Ver as visitas da equipe (filiais do escopo)" },
        ],
    },
    {
        id: "cotacoes",
        label: "Cotações",
        viewKey: "quotes.view",
        scopes: ["filial", "carteira"],
        children: [
            { key: "quotes.view", label: "Visualizar cotações" },
            { key: "quotes.edit", label: "Criar e editar cotações" },
            { key: "quotes.send", label: "Enviar cotações pelo WhatsApp e baixar o PDF" },
        ],
    },
    {
        id: "propostas",
        label: "Propostas",
        viewKey: "proposals.view",
        scopes: ["filial", "carteira"],
        children: [
            { key: "proposals.view", label: "Visualizar propostas e abrir o PDF" },
            { key: "proposals.create", label: "Gerar propostas e registrar o resultado (aprovada ou reprovada)" },
            { key: "proposals.send", label: "Enviar propostas pelo WhatsApp" },
        ],
    },
    {
        id: "atendimento",
        label: "Atendimento",
        viewKey: "conversations.view",
        scopes: ["filial", "carteira"],
        children: [
            { key: "conversations.view", label: "Visualizar conversas" },
            { key: "conversations.reply", label: "Responder conversas" },
            { key: "conversations.reply_others", label: "Responder conversas assumidas por outra pessoa" },
            { key: "conversations.take", label: "Assumir e devolver conversas" },
            { key: "conversations.bolsao", label: "Ver o Bolsão (conversas e clientes sem dono: Atendimento, Clientes e carteira)" },
            { key: "conversations.assign", label: "Atribuir e transferir conversas" },
            { key: "conversations.send_template", label: "Enviar template" },
            { key: "conversations.opt_out", label: "Registrar opt-out manual" },
            { key: "conversations.contact_memories", label: "Editar e excluir as memórias do contato registradas pelo Agente Atendente" },
            // ZC-42: só o Administrador nasce com ela (coringa); nenhum perfil de fábrica a recebe.
            { key: "conversations.reset", label: "Resetar a conversa do contato (apaga mensagens e memórias do Agente Atendente)", sensitive: true },
        ],
    },
    {
        id: "agente-vendedor",
        label: "Agente Atendente",
        viewKey: "sales_agent.configure",
        scopes: ["filial"],
        children: [
            { key: "sales_agent.configure", label: "Configurar, simular, ligar e desligar o agente (exige acesso a todas as filiais)", sensitive: true },
        ],
    },
    {
        id: "agente-classificador",
        label: "Agente Classificador",
        viewKey: "classificador.opportunities",
        scopes: ["filial", "carteira"],
        children: [
            { key: "classificador.opportunities", label: "Ver oportunidades (clientes no momento de recompra ou atrasados do seu escopo)" },
            { key: "classificador.results", label: "Ver o resultado das indicações (taxa de resposta dos indicados × não indicados)" },
            { key: "classificador.configure", label: "Configurar o Classificador: abas, sugestões da IA, produtos afins, ligar e desligar (exige acesso a todas as filiais)", sensitive: true },
        ],
    },
    {
        id: "agente-garimpeiro",
        label: "Agente Garimpeiro",
        viewKey: "garimpeiro.view",
        scopes: ["filial"],
        children: [
            { key: "garimpeiro.view", label: "Ver a configuração, os motivos de desqualificação, as memórias e as execuções do Agente Garimpeiro" },
            {
                key: "garimpeiro.configure",
                label: "Configurar o Garimpeiro: ligar e desligar, critérios, coluna de destino, desqualificação e memórias (exige acesso a todas as filiais)",
                sensitive: true,
            },
        ],
    },
    {
        // ZC-93: cada capacidade num subgrupo sem `viewKey` comum — ver, configurar e gerir envios são concedidos à parte.
        id: "marketing",
        label: "Marketing",
        children: [
            {
                id: "marketing-jornada",
                label: "Origem e jornada",
                viewKey: "marketing.view",
                scopes: ["filial", "carteira"],
                children: [{ key: "marketing.view", label: "Ver o painel de Marketing, diagnóstico, reconciliação e jornada dos leads que a pessoa já alcança" }],
            },
            {
                id: "marketing-contato",
                label: "Autorização e privacidade do contato",
                scopes: ["filial", "carteira"],
                children: [
                    { key: "marketing.consent", label: "Registrar autorização, recusa e revogação publicitária do contato", sensitive: true },
                    { key: "marketing.privacy", label: "Consultar e eliminar os dados publicitários do contato", sensitive: true },
                ],
            },
            {
                id: "marketing-configuracao",
                label: "Configuração",
                scopes: ["filial"],
                children: [{ key: "marketing.configure", label: "Ligar, desligar e configurar o Marketing (exige acesso a todas as filiais)", sensitive: true }],
            },
            {
                id: "marketing-envios",
                label: "Envios publicitários",
                scopes: ["filial", "carteira"],
                children: [{ key: "marketing.manage_sends", label: "Comprovar conversões e testar, validar, ativar, pausar e reprocessar os envios a plataformas de anúncios (ativar o Google Ads ou a devolução dos Formulários da Meta exige acesso a todas as filiais e carteiras)", sensitive: true }],
            },
        ],
    },
    {
        id: "campanhas",
        label: "Campanhas",
        viewKey: "campaigns.view",
        scopes: ["filial"],
        children: [
            { key: "campaigns.view", label: "Visualizar campanhas" },
            { key: "campaigns.edit", label: "Criar e editar campanhas" },
            { key: "campaigns.submit", label: "Submeter para aprovação" },
            { key: "campaigns.approve", label: "Aprovar e devolver campanhas", sensitive: true },
            { key: "campaigns.dispatch", label: "Iniciar, pausar, retomar e concluir disparo", sensitive: true },
            { key: "campaigns.abort", label: "Abortar disparo", sensitive: true },
            { key: "campaigns.clients", label: "Ver os clientes da campanha (contato, etapa e conversão)" },
        ],
    },
    {
        id: "produtos",
        label: "Produtos",
        viewKey: "products.view",
        children: [
            { key: "products.view", label: "Visualizar produtos" },
            { key: "products.edit", label: "Cadastrar, editar e excluir produtos" },
            { key: "products.import", label: "Importar planilha de produtos", sensitive: true },
            { key: "products.prices.import", label: "Importar tabela de preços e cancelar importação agendada", sensitive: true },
        ],
    },
    {
        id: "estoque",
        label: "Estoque",
        viewKey: "stock.view",
        children: [
            { key: "stock.view", label: "Ver estoque (colunas, aba, tela, selos e Consultar estoque)" },
            { key: "stock.import", label: "Importar planilha de estoque", sensitive: true },
        ],
    },
    {
        // ZC-17: cadastro da própria empresa e das pessoas dela, dentro do CRM (sem a Administração global).
        id: "cadastros-empresa",
        label: "Cadastros da empresa",
        children: [
            {
                id: "empresa-dados",
                label: "Empresa (dados gerais)",
                viewKey: "company.data.view",
                children: [
                    { key: "company.data.view", label: "Ver o cadastro da empresa (dados gerais, tema, regionais e filiais)" },
                    { key: "company.data.edit", label: "Alterar nome, identificador e tema (cores, logo e capa) da empresa", sensitive: true },
                ],
            },
            {
                id: "empresa-filiais",
                label: "Filiais e regionais da empresa",
                viewKey: "company.data.view",
                children: [
                    { key: "company.branches.edit", label: "Cadastrar e editar filiais e regionais desta empresa" },
                    { key: "company.branches.import", label: "Importar planilha de filiais e regionais desta empresa", sensitive: true },
                ],
            },
            {
                id: "empresa-usuarios",
                label: "Usuários da empresa",
                viewKey: "company.users.view",
                children: [
                    { key: "company.users.view", label: "Ver os usuários vinculados à empresa" },
                    {
                        key: "company.users.edit",
                        label: "Convidar por e-mail, cadastrar, definir perfis e filiais nesta empresa e remover o vínculo",
                        sensitive: true,
                    },
                ],
            },
            {
                // ZC-26: perfis que pertencem à empresa (só valem dentro dela).
                id: "empresa-perfis",
                label: "Perfis da empresa",
                viewKey: "company.roles.view",
                children: [
                    { key: "company.roles.view", label: "Ver os perfis da empresa" },
                    {
                        key: "company.roles.edit",
                        label: "Criar, editar, reordenar e excluir os perfis desta empresa",
                        sensitive: true,
                    },
                ],
            },
        ],
    },
    {
        id: "ofertas",
        label: "Ofertas",
        viewKey: "offers.view",
        scopes: ["filial"],
        children: [
            { key: "offers.view", label: "Visualizar ofertas" },
            { key: "offers.edit", label: "Criar, editar e excluir ofertas e descontos" },
            { key: "offers.import", label: "Importar planilha de ofertas", sensitive: true },
        ],
    },
    {
        id: "configuracoes",
        label: "Configurações da empresa",
        children: [
            {
                id: "configuracoes-fontes",
                label: "Fontes de dados",
                viewKey: "settings.datasources.view",
                children: [
                    { key: "settings.datasources.view", label: "Ver de onde vêm os dados da empresa (fontes e sincronização)" },
                    { key: "settings.datasources.manage", label: "Trocar a fonte dos dados e sincronizar agora", sensitive: true },
                    { key: "purchase_history.import", label: "Importar planilha de histórico de compras", sensitive: true },
                ],
            },
            {
                id: "configuracoes-ficha-cliente",
                label: "Ficha do cliente",
                viewKey: "settings.clientprofile.view",
                children: [
                    { key: "settings.clientprofile.view", label: "Ver os campos personalizados, os painéis da ficha do cliente e a regra da situação de compra" },
                    { key: "settings.clientprofile.manage", label: "Criar, editar, arquivar e ordenar campos personalizados; alterar a regra da situação de compra (empresa e filiais)", sensitive: true },
                ],
            },
            {
                id: "configuracoes-dashboards",
                label: "Dashboards",
                viewKey: "settings.dashboards.view",
                children: [
                    { key: "settings.dashboards.view", label: "Ver as configurações dos dashboards (indicadores de volume e prazos)" },
                    { key: "settings.dashboards.edit", label: "Alterar as configurações dos dashboards", sensitive: true },
                ],
            },
            {
                id: "configuracoes-metas",
                label: "Metas",
                viewKey: "settings.goals.view",
                children: [
                    { key: "settings.goals.view", label: "Ver os tipos de meta das campanhas" },
                    { key: "settings.goals.edit", label: "Criar, editar e desativar tipos de meta", sensitive: true },
                ],
            },
            {
                id: "configuracoes-publicos",
                label: "Públicos prontos",
                viewKey: "settings.audiences.edit",
                // Configuração da empresa inteira (#197): sem escopo de filial.
                children: [{ key: "settings.audiences.edit", label: "Configurar públicos prontos (criar, editar, ativar, desativar e reordenar)", sensitive: true }],
            },
            {
                id: "configuracoes-alertas",
                label: "Alertas",
                viewKey: "settings.alerts.view",
                // Configuração da empresa inteira (#166): sem escopo de filial.
                children: [
                    { key: "settings.alerts.view", label: "Ver a configuração dos alertas" },
                    { key: "settings.alerts.edit", label: "Ligar, desligar e mudar o prazo dos alertas", sensitive: true },
                ],
            },
            {
                id: "configuracoes-carteira",
                label: "Carteira",
                viewKey: "settings.portfolio.view",
                children: [
                    { key: "settings.portfolio.view", label: "Ver a aba Carteira (tipos de compromisso, Devolução ao Bolsão, Importância do cliente, Resumo matinal e Visitas)" },
                    { key: "settings.portfolio.edit", label: "Criar, editar e desativar tipos de compromisso", sensitive: true },
                    { key: "settings.portfolio.return", label: "Alterar a Devolução ao Bolsão (dias sem contato e aviso)", sensitive: true },
                    { key: "settings.portfolio.importance", label: "Alterar a Importância do cliente (cortes e ordem da Prioridade)", sensitive: true },
                    { key: "settings.portfolio.morning_summary", label: "Alterar o Resumo matinal (ligado, horário, dias e template)", sensitive: true },
                    { key: "settings.portfolio.visits", label: "Alterar Visitas (ligar, raio, ciclo, motivos, formulário e lembrete)", sensitive: true },
                ],
            },
            {
                id: "configuracoes-vendas",
                label: "Vendas (modelos de proposta)",
                viewKey: "settings.sales.view",
                // Modelo de uma filial: só quem tem a filial no escopo; "Todas as filiais" exige escopo global.
                scopes: ["filial"],
                children: [
                    { key: "settings.sales.view", label: "Visualizar os modelos de proposta" },
                    { key: "settings.sales.edit", label: "Criar, editar e excluir modelos de proposta das filiais do escopo" },
                ],
            },
            {
                id: "configuracoes-vendas-preferencias",
                label: "Vendas (preferências da empresa)",
                viewKey: "settings.sales.view",
                // Preferência da empresa inteira: sem escopo de filial.
                children: [
                    { key: "settings.sales.preferences.edit", label: "Alterar se o histórico do cliente exibe e contabiliza as cotações e propostas canceladas", sensitive: true },
                ],
            },
            {
                id: "configuracoes-produtos",
                label: "Produtos",
                viewKey: "settings.products.view",
                children: [
                    { key: "settings.products.view", label: "Ver as condições de pagamento e os campos personalizados dos produtos" },
                    { key: "settings.products.manage", label: "Criar, editar, arquivar e ordenar condições de pagamento e campos dos produtos", sensitive: true },
                ],
            },
            {
                id: "configuracoes-whatsapp",
                label: "WhatsApp",
                viewKey: "settings.whatsapp.view",
                children: [
                    { key: "settings.whatsapp.view", label: "Ver os números de WhatsApp da empresa, a situação na Meta e os templates" },
                    { key: "settings.whatsapp.edit", label: "Cadastrar, alterar ou remover números e credenciais da Meta; alterar a confirmação de leitura", sensitive: true },
                    { key: "settings.whatsapp.select", label: "Ativar e desativar números de WhatsApp da empresa", sensitive: true },
                    { key: "settings.whatsapp.templates", label: "Criar, editar, excluir e sincronizar templates do WhatsApp", sensitive: true },
                    // Custos do WhatsApp (ZC-45): sub-aba Custos, limites mensais de gasto e o que acontece ao atingir.
                    { key: "settings.whatsapp.costs.view", label: "Ver os custos do WhatsApp da empresa e os limites de gasto", sensitive: true },
                    { key: "settings.whatsapp.costs.edit", label: "Definir os limites mensais de gasto com WhatsApp e o que acontece ao atingir", sensitive: true },
                ],
            },
        ],
    },
    {
        // Plano da empresa (ZC-12): consumo dos limites e a página de planos do app (a contratação ainda é "Em desenvolvimento").
        id: "meu-plano",
        label: "Meu plano",
        viewKey: "company_plan.view",
        children: [
            { key: "company_plan.view", label: "Ver plano e consumo (menu Meu plano e o aviso de limite no topo)" },
            { key: "company_plan.manage", label: "Alterar plano e contratar vagas", sensitive: true },
        ],
    },
    {
        // Token pessoal do MCP (ZC-19): `view` mostra a aba e é exigida para o token funcionar; `manage` gera e revoga.
        id: "meu-perfil",
        label: "Meu perfil",
        viewKey: "profile.api_token.view",
        children: [
            { key: "profile.api_token.view", label: "Ver os próprios tokens de acesso de agentes (MCP) e conectar agentes com eles" },
            { key: "profile.api_token.manage", label: "Gerar e revogar os próprios tokens de acesso de agentes (MCP)", sensitive: true },
        ],
    },
    {
        id: "administracao",
        label: "Administração",
        children: [
            {
                id: "admin-empresas",
                label: "Empresas e filiais",
                viewKey: "companies.view",
                children: [
                    { key: "companies.view", label: "Visualizar empresas" },
                    { key: "companies.edit", label: "Cadastrar e editar empresas" },
                    { key: "branches.edit", label: "Cadastrar e editar filiais e regionais" },
                    { key: "branches.import", label: "Importar planilha de filiais e regionais" },
                    { key: "companies.plan", label: "Alterar plano da empresa", sensitive: true },
                ],
            },
            {
                id: "admin-usuarios",
                label: "Usuários",
                viewKey: "users.view",
                children: [
                    { key: "users.view", label: "Visualizar usuários" },
                    { key: "users.edit", label: "Cadastrar, editar, excluir e distribuir perfis" },
                    { key: "users.invite_batch", label: "Cadastrar usuários em lote" },
                ],
            },
            {
                id: "admin-cargos",
                label: "Perfis",
                viewKey: "roles.view",
                children: [
                    { key: "roles.view", label: "Visualizar perfis" },
                    { key: "roles.edit", label: "Definir perfis e permissões", sensitive: true },
                ],
            },
            {
                id: "admin-cursos",
                label: "Cursos do Aprender",
                viewKey: "learning.manage",
                children: [{ key: "learning.manage", label: "Gerenciar cursos", sensitive: true }],
            },
            {
                id: "admin-auditoria",
                label: "Auditoria",
                children: [{ key: "audit.view", label: "Visualizar trilha de auditoria" }],
            },
        ],
    },
    {
        id: "integracoes",
        label: "Integrações",
        sensitive: true,
        children: [
            {
                id: "integracao-auth",
                label: "Autenticação",
                viewKey: "integrations.auth.view",
                children: [
                    { key: "integrations.auth.view", label: "Visualizar" },
                    { key: "integrations.auth.edit", label: "Editar os métodos de entrada, o login com Google, a sessão e os e-mails (recuperação de senha, convite e confirmação de cadastro)", sensitive: true },
                ],
            },
            {
                id: "integracao-perfix",
                label: "Perfix",
                viewKey: "integrations.perfix.view",
                children: [
                    { key: "integrations.perfix.view", label: "Visualizar" },
                    { key: "integrations.perfix.edit", label: "Editar o perfil padrão dos novos usuários", sensitive: true },
                ],
            },
            {
                id: "integracao-pusher",
                label: "Pusher",
                viewKey: "integrations.pusher.view",
                children: [
                    { key: "integrations.pusher.view", label: "Visualizar" },
                    { key: "integrations.pusher.edit", label: "Editar" },
                ],
            },
            {
                id: "integracao-smtp",
                label: "SMTP",
                viewKey: "integrations.smtp.view",
                children: [
                    { key: "integrations.smtp.view", label: "Visualizar" },
                    { key: "integrations.smtp.edit", label: "Editar" },
                ],
            },
            {
                id: "integracao-storage_s3",
                label: "Storage S3",
                viewKey: "integrations.storage_s3.view",
                children: [
                    { key: "integrations.storage_s3.view", label: "Visualizar" },
                    { key: "integrations.storage_s3.edit", label: "Editar" },
                ],
            },
            {
                id: "integracao-crm_api",
                label: "API do CRM",
                viewKey: "integrations.crm_api.view",
                children: [
                    { key: "integrations.crm_api.view", label: "Visualizar" },
                    { key: "integrations.crm_api.edit", label: "Editar" },
                    { key: "integrations.crm_api.explore", label: "Explorar a API" },
                    { key: "integrations.crm_api.tokens", label: "Gerar e revogar tokens do sistema (API de entrada em várias empresas)", sensitive: true },
                ],
            },
            {
                id: "integracao-crons",
                label: "Crons",
                viewKey: "integrations.crons.view",
                children: [
                    { key: "integrations.crons.view", label: "Visualizar" },
                    { key: "integrations.crons.edit", label: "Editar" },
                    { key: "integrations.crons.explore", label: "Explorar a API" },
                    { key: "integrations.crons.run", label: "Executar rotina agora" },
                ],
            },
            {
                id: "integracao-cep",
                label: "Consulta de CEP",
                viewKey: "integrations.cep.view",
                children: [
                    { key: "integrations.cep.view", label: "Visualizar" },
                    { key: "integrations.cep.edit", label: "Editar" },
                    { key: "integrations.cep.explore", label: "Explorar a API" },
                ],
            },
            {
                id: "integracao-exa",
                label: "Exa.ai (busca na web do Agente Garimpeiro)",
                viewKey: "integrations.exa.view",
                children: [
                    { key: "integrations.exa.view", label: "Visualizar" },
                    { key: "integrations.exa.edit", label: "Editar a chave de API", sensitive: true },
                ],
            },
            {
                // ZC-75: as mesmas chaves valem para "Provedores de IA" e "Agentes" (e as fontes de custo PTAX e models.dev).
                id: "integracao-ai",
                label: "Provedores de IA e Agentes",
                viewKey: "integrations.ai.view",
                children: [
                    { key: "integrations.ai.view", label: "Visualizar" },
                    { key: "integrations.ai.edit", label: "Editar provedores e chaves de IA, os agentes e as memórias globais do Agente Atendente", sensitive: true },
                    { key: "integrations.ai.explore", label: "Explorar a API" },
                ],
            },
            {
                id: "integracao-engramind",
                label: "Engramind (memórias do Agente Atendente)",
                viewKey: "integrations.engramind.view",
                children: [
                    { key: "integrations.engramind.view", label: "Visualizar" },
                    { key: "integrations.engramind.edit", label: "Editar a conexão, executar a configuração automática e a fila de pendências", sensitive: true },
                    { key: "integrations.engramind.explore", label: "Explorar a API" },
                ],
            },
            {
                id: "integracao-atendimento",
                label: "Atendimento",
                viewKey: "integrations.atendimento.view",
                children: [
                    { key: "integrations.atendimento.view", label: "Visualizar" },
                    { key: "integrations.atendimento.edit", label: "Editar as preferências do atendimento" },
                    { key: "integrations.atendimento.explore", label: "Explorar a API" },
                ],
            },
            {
                id: "integracao-meta",
                label: "Meta (WhatsApp)",
                viewKey: "integrations.meta.view",
                children: [
                    { key: "integrations.meta.view", label: "Visualizar" },
                    { key: "integrations.meta.edit", label: "Editar o token de verificação do webhook, o modo da mídia recebida e o App do Zaturno", sensitive: true },
                    { key: "integrations.meta.explore", label: "Explorar a API" },
                ],
            },
            {
                id: "integracao-marketing",
                label: "Marketing",
                viewKey: "integrations.marketing.view",
                children: [
                    { key: "integrations.marketing.view", label: "Visualizar" },
                    { key: "integrations.marketing.edit", label: "Alterar os prazos de autorização e retenção dos dados publicitários", sensitive: true },
                ],
            },
            {
                id: "integracao-evolution",
                label: "Evolution API (WhatsApp Web)",
                viewKey: "integrations.evolution.view",
                children: [
                    { key: "integrations.evolution.view", label: "Visualizar" },
                    { key: "integrations.evolution.edit", label: "Editar o endereço do servidor e a chave global", sensitive: true },
                ],
            },
            {
                id: "integracao-tema",
                label: "Tema",
                viewKey: "integrations.tema.view",
                children: [
                    { key: "integrations.tema.view", label: "Visualizar" },
                    { key: "integrations.tema.edit", label: "Editar a cor e a marca da plataforma", sensitive: true },
                ],
            },
            {
                id: "integracao-planos",
                label: "Planos",
                viewKey: "integrations.planos.view",
                children: [
                    { key: "integrations.planos.view", label: "Visualizar" },
                    { key: "integrations.planos.edit", label: "Editar os planos, preços e benefícios da página inicial", sensitive: true },
                ],
            },
            {
                id: "integracao-termos",
                label: "Termos e privacidade",
                viewKey: "integrations.termos.view",
                children: [
                    { key: "integrations.termos.view", label: "Visualizar" },
                    { key: "integrations.termos.edit", label: "Publicar novas versões dos termos de uso e da política de privacidade", sensitive: true },
                ],
            },
            {
                id: "integracao-landing",
                label: "Landing Page",
                viewKey: "integrations.landing.view",
                children: [
                    { key: "integrations.landing.view", label: "Visualizar" },
                    { key: "integrations.landing.edit", label: "Publicar novas versões da página de apresentação", sensitive: true },
                ],
            },
            {
                id: "integracao-guides",
                label: "Guias",
                viewKey: "integrations.guides.view",
                children: [
                    { key: "integrations.guides.view", label: "Visualizar" },
                    { key: "integrations.guides.edit", label: "Criar, editar e publicar os guias de primeiros passos", sensitive: true },
                ],
            },
            {
                id: "integracao-pagamentos",
                label: "Pagamentos",
                viewKey: "integrations.pagamentos.view",
                children: [
                    { key: "integrations.pagamentos.view", label: "Visualizar" },
                    { key: "integrations.pagamentos.edit", label: "Configurar o gateway de pagamento e registrar o webhook", sensitive: true },
                ],
            },
        ],
    },
] as const satisfies readonly PermissionBranchDef[]

export const catalog = defineCatalog(PERMISSION_TREE)

export type PermissionKey = LeafKeysOf<typeof PERMISSION_TREE>
export type PermissionNodeId = NodeIdsOf<typeof PERMISSION_TREE>
export type StoredPermission = PermissionKey | Wildcard

export { WILDCARD }

export const ALL_PERMISSION_KEYS = catalog.keys

export const INTEGRATION_PERMISSION_IDS = ACTIVE_INTEGRATIONS.map(([id]) => id)
