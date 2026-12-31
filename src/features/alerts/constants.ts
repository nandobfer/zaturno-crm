/**
 * Central de alertas. Tipos, faixas, prazos e textos fixos — fonte única para o
 * motor (servidor), as APIs e as telas.
 */

/** Tipos que funcionam (ligáveis em Configurações › Alertas). */
export const ACTIVE_ALERT_TYPES = ["atividade_vencida", "lead_sem_responsavel", "proposta_sem_resposta", "lead_parado", "visita_atrasada", "sem_proxima_acao", "custo_whatsapp","marketing_falhas","marketing_credencial","marketing_queda"] as const
export type ActiveAlertType = (typeof ACTIVE_ALERT_TYPES)[number]

/** Tipos mostrados como "Em desenvolvimento" (sempre desligados). */
export const UPCOMING_ALERT_TYPES = ["titulo_vencido", "equipe_em_campo", "carteira_desbalanceada"] as const
export type UpcomingAlertType = (typeof UPCOMING_ALERT_TYPES)[number]

export const ALERT_TYPES = [...ACTIVE_ALERT_TYPES, ...UPCOMING_ALERT_TYPES] as const
export type AlertType = (typeof ALERT_TYPES)[number]

export const isActiveAlertType = (tipo: string): tipo is ActiveAlertType => (ACTIVE_ALERT_TYPES as readonly string[]).includes(tipo)

/** Faixas de urgência, na ordem de exibição. */
export const ALERT_BANDS = ["agir_agora", "atencao", "acompanhar"] as const
export type AlertBand = (typeof ALERT_BANDS)[number]

export const ALERT_BAND_LABELS: Record<AlertBand, { titulo: string; descricao: string }> = {
    agir_agora: { titulo: "Agir agora", descricao: "atrasados ou esperando dono" },
    atencao: { titulo: "Atenção", descricao: "passaram do prazo configurado" },
    acompanhar: { titulo: "Acompanhar", descricao: "sem prazo vencido" },
}

/** Ordem numérica da faixa (gravada no alerta para ordenar no banco). */
/** Cor da faixa nas etiquetas (`Lozenge`): tela e sino. */
export const ALERT_BAND_APPEARANCE = { agir_agora: "danger", atencao: "warning", acompanhar: "information" } as const satisfies Record<AlertBand, string>

export const ALERT_BAND_ORDER: Record<AlertBand, number> = { agir_agora: 0, atencao: 1, acompanhar: 2 }

export type AlertDeadlineUnit = "dias" | "dias_uteis" | "horas" | "falhas" | "pontos"

export const ALERT_UNIT_LABELS: Record<AlertDeadlineUnit, string> = {falhas:"Falhas consecutivas",pontos:"Pontos percentuais", dias: "Prazo (dias)", dias_uteis: "Prazo (dias úteis)", horas: "Prazo (horas)" }

export const ALERT_GROUPS = ["vendas", "campo", "carteira", "custos","marketing"] as const
export type AlertGroup = (typeof ALERT_GROUPS)[number]

export const ALERT_GROUP_LABELS: Record<AlertGroup, { titulo: string; descricao: string }> = {
    vendas: { titulo: "Vendas", descricao: "Atividades, leads e propostas do funil." },
    campo: { titulo: "Campo", descricao: "Visitas e a equipe na rua." },
    carteira: { titulo: "Carteira e financeiro", descricao: "Distribuição das carteiras e títulos dos clientes." },
    marketing:{titulo:"Marketing",descricao:"Saúde dos envios publicitários e das conexões."},
    custos: { titulo: "Custos", descricao: "Gasto com WhatsApp e limites." },
}

/** Registro de origem do alerta (botão do detalhe). */
export type AlertRefKind = "task" | "lead" | "proposal" | "client" | "whatsapp_costs" | "marketing" | "marketing_config"

export const ALERT_REF_ACTIONS: Record<AlertRefKind, string> = {
    task: "Abrir atividade",
    lead: "Abrir no funil",
    proposal: "Abrir proposta",
    client: "Abrir cliente",
    marketing:"Abrir diagnóstico",marketing_config:"Configurar conexões",
    whatsapp_costs: "Abrir custos",
}

export interface AlertTypeDef {
    label: string
    descricao: string
    grupo: AlertGroup
    faixa: AlertBand
    /** `null` = sem prazo próprio ("O prazo é o da tela de origem."). */
    unidade: AlertDeadlineUnit | null
    prazoPadrao: number | null
    min: number | null
    max: number | null
    fechaQuando: string | null
    ref: AlertRefKind | null
    /** Texto da dependência dos tipos "Em desenvolvimento". */
    dependencia?: string
    /** Texto no lugar do prazo, nos tipos sem prazo (padrão: {@link NO_OWN_DEADLINE}). */
    semPrazo?: string
    /** `false` = só fecha com "Marcar como resolvido" (sem "Ignorar", nem em lote). */
    ignoravel?: boolean
    /** Ligado sem configuração gravada (padrão `true`; o custo do WhatsApp nasce desligado). */
    padraoLigado?: boolean
}

export const ALERT_TYPE_DEFS: Record<AlertType, AlertTypeDef> = {
    atividade_vencida: {
        label: "Atividade vencida",
        descricao: "Tarefa aberta depois do prazo, mais a tolerância.",
        grupo: "vendas",
        faixa: "agir_agora",
        unidade: "dias",
        prazoPadrao: 0,
        min: 0,
        max: 30,
        fechaQuando: "A atividade for concluída, cancelada ou mudar de data.",
        ref: "task",
    },
    lead_sem_responsavel: {
        label: "Lead sem responsável",
        descricao: "Lead aberto no funil sem responsável depois do prazo.",
        grupo: "vendas",
        faixa: "agir_agora",
        unidade: "horas",
        prazoPadrao: 2,
        min: 1,
        max: 168,
        fechaQuando: "Alguém assumir o lead ou ele sair do funil.",
        ref: "lead",
    },
    proposta_sem_resposta: {
        label: "Proposta sem resposta",
        descricao: "Proposta enviada pelo WhatsApp sem resultado e sem mensagem do cliente depois do envio.",
        grupo: "vendas",
        faixa: "atencao",
        unidade: "dias_uteis",
        prazoPadrao: 2,
        min: 1,
        max: 30,
        fechaQuando: "O cliente responder no WhatsApp, ou a proposta for aprovada, reprovada ou substituída.",
        ref: "proposal",
    },
    lead_parado: {
        label: "Lead parado na etapa",
        descricao: "Lead aberto, com responsável, sem mudar de etapa no prazo.",
        grupo: "vendas",
        faixa: "atencao",
        unidade: "dias",
        prazoPadrao: 7,
        min: 1,
        max: 180,
        fechaQuando: "O lead mudar de etapa ou sair do funil.",
        ref: "lead",
    },
    sem_proxima_acao: {
        label: "Sem próxima ação",
        descricao: "Lead aberto, com responsável, sem tarefa ou compromisso agendado.",
        grupo: "vendas",
        faixa: "acompanhar",
        unidade: "dias",
        prazoPadrao: 1,
        min: 1,
        max: 60,
        fechaQuando: "Uma tarefa ou compromisso for agendado para o lead, ou ele sair do funil.",
        ref: "lead",
    },
    visita_atrasada: {
        label: "Visita atrasada",
        descricao: "Cliente com vendedor que passou do ciclo de visita, mais o prazo.",
        grupo: "campo",
        faixa: "atencao",
        unidade: "dias",
        prazoPadrao: 7,
        min: 0,
        max: 180,
        fechaQuando: "O vendedor fizer o check-out de uma visita a este cliente.",
        ref: "client",
    },
    marketing_falhas:{label:"Falhas consecutivas de envio",descricao:"Marcos diferentes recusados pelo mesmo destino.",grupo:"marketing",faixa:"agir_agora",unidade:"falhas",prazoPadrao:3,min:1,max:10000,fechaQuando:"Um novo envio for aceito.",ref:"marketing",padraoLigado:false},
    marketing_credencial:{label:"Credencial vencida ou próxima do vencimento",descricao:"Antecedência quando houver prazo definitivo. Sem data informada, só uma recusa ou pedido de reconexão gera alerta.",grupo:"marketing",faixa:"agir_agora",unidade:"dias",prazoPadrao:7,min:0,max:365,fechaQuando:"A conexão voltar a ser válida e verificada.",ref:"marketing_config",padraoLigado:false},
    marketing_queda:{label:"Queda na taxa de aceite",descricao:"Compara duas semanas completas de transmissões por etapa e destino.",grupo:"marketing",faixa:"atencao",unidade:"pontos",prazoPadrao:15,min:1,max:100,fechaQuando:"A queda ficar abaixo do limite em períodos comparáveis.",ref:"marketing",padraoLigado:false},
    custo_whatsapp: {
        label: "Custo do WhatsApp perto do limite",
        descricao: "Gasto com WhatsApp no mês do plano chegando ao limite mensal (plano, empresa ou número).",
        grupo: "custos",
        faixa: "atencao",
        unidade: null,
        prazoPadrao: null,
        min: null,
        max: null,
        fechaQuando: "O gasto voltar a ficar abaixo do percentual de aviso (por exemplo, quando o mês do plano virar) ou o tipo for desligado.",
        ref: "whatsapp_costs",
        semPrazo: "O ciclo é o mês do plano da empresa.",
        padraoLigado: false,
    },
    equipe_em_campo: {
        label: "Equipe em campo",
        descricao: "Sem check-in, check-in fora do raio e visita esquecida.",
        grupo: "campo",
        faixa: "agir_agora",
        unidade: null,
        prazoPadrao: null,
        min: null,
        max: null,
        fechaQuando: null,
        ref: null,
        dependencia: "Depende da tela Equipe em campo.",
    },
    carteira_desbalanceada: {
        label: "Carteira desbalanceada",
        descricao: "Carteira acima do máximo ou abaixo do mínimo.",
        grupo: "carteira",
        faixa: "acompanhar",
        unidade: null,
        prazoPadrao: null,
        min: null,
        max: null,
        fechaQuando: null,
        ref: null,
        dependencia: "Depende do painel do gerente na tela Carteiras.",
    },
    titulo_vencido: {
        label: "Título vencido",
        descricao: "Título do cliente vencido e não pago.",
        grupo: "carteira",
        faixa: "agir_agora",
        unidade: "dias",
        prazoPadrao: 1,
        min: 1,
        max: 30,
        fechaQuando: null,
        ref: "client",
        dependencia: "Depende da consulta dos títulos dos clientes.",
    },
}

/** Aviso do tipo Visita atrasada quando a empresa não usa Visitas. */
export const VISITS_OFF_NOTICE = "Ligue as Visitas em Configurações › Carteira para usar este alerta."
/** "Ignorar" num tipo que só fecha com "Marcar como resolvido". */
export const NOT_IGNORABLE_MESSAGE = "Este alerta só fecha com Marcar como resolvido."
export const NO_OWN_DEADLINE = "O prazo é o da tela de origem."

export const ALERT_STATUSES = ["aberto", "fechou_sozinho", "resolvido", "ignorado"] as const
export type AlertStatus = (typeof ALERT_STATUSES)[number]

export const ALERT_STATUS_LABELS: Record<AlertStatus, string> = { aberto: "Aberto", fechou_sozinho: "Fechou sozinho", resolvido: "Resolvido", ignorado: "Ignorado" }

export const ALERT_TABS = ["abertos", "resolvidos", "ignorados"] as const
export type AlertTab = (typeof ALERT_TABS)[number]

export const ALERT_TAB_STATUSES: Record<AlertTab, readonly AlertStatus[]> = {
    abertos: ["aberto"],
    resolvidos: ["resolvido", "fechou_sozinho"],
    ignorados: ["ignorado"],
}

export const ALERT_VIEWS = ["meus", "equipe"] as const
export type AlertView = (typeof ALERT_VIEWS)[number]

export const ALERT_HISTORY_TYPES = ["criado", "fechou_sozinho", "reaberto", "resolvido", "ignorado"] as const
export type AlertHistoryType = (typeof ALERT_HISTORY_TYPES)[number]

export const ALERT_HISTORY_LABELS: Record<AlertHistoryType, string> = {
    criado: "Alerta criado",
    fechou_sozinho: "Fechou sozinho",
    reaberto: "Alerta reaberto",
    resolvido: "Marcado como resolvido",
    ignorado: "Ignorado",
}

/** Histórico do alerta ignorado pelo lote (#287). */
export const ALERT_BULK_IGNORED_LABEL = "Ignorado em lote"

/** Toast do "Ignorar em lote" (#287): os filtrados ou os selecionados. */
export function bulkIgnoredMessage(count: number): string {
    if (count === 0) return "Nenhum alerta ignorado: eles já tinham sido fechados."
    return `${count === 1 ? "1 alerta ignorado" : `${count.toLocaleString("pt-BR")} alertas ignorados`}. Se o problema voltar, um novo alerta aparece.`
}

/** Máximo de alertas por "Ignorar os N filtrados" (#287); acima disso, a pessoa repete. */
export const ALERT_BULK_LIMIT = 5000

/** Máximo de alertas marcados na lista por vez (#287). */
export const ALERT_SELECTION_MAX = 200

/** Autor das ações automáticas no histórico. */
export const ROUTINE_ACTOR = "Rotina de alertas"

export const IGNORE_REASONS = ["ja_tratei", "cliente_aguardar", "nao_se_aplica", "outro"] as const
export type IgnoreReason = (typeof IGNORE_REASONS)[number]

export const IGNORE_REASON_LABELS: Record<IgnoreReason, string> = {
    ja_tratei: "Já tratei fora do CRM",
    cliente_aguardar: "O cliente pediu para aguardar",
    nao_se_aplica: "Não se aplica a este caso",
    outro: "Outro",
}

export const IGNORE_DETAIL_MAX = 500

/** Limites das listas. */
/** Tela Alertas: 50 por página, com rolagem infinita. */
export const ALERT_PAGE_SIZE = 50
export const ALERT_PANEL_LIMIT = 8

/** Evento de tempo real, com payload vazio (`{}`): o cliente só refaz as consultas dos alertas. */
export const ALERTS_CHANGED_EVENT = "alerts-changed"

export const ALERT_MESSAGES = {
    alreadyClosed: "Este alerta já foi fechado",
    resolved: "Alerta marcado como resolvido.",
    ignored: "Alerta ignorado. Se o problema voltar, um novo alerta aparece.",
    closeFailed: "Não foi possível fechar o alerta.",
    bulkIgnoreFailed: "Não foi possível ignorar os alertas.",
    bulkLimit: `Foram ignorados ${ALERT_BULK_LIMIT.toLocaleString("pt-BR")} alertas. Repita para ignorar os demais.`,
    settingsSaved: "Configuração dos alertas salva. Os alertas são reavaliados em instantes.",
    emptyPanel: "Nenhum alerta aberto. Tudo em dia.",
    loadFailed: "Não foi possível carregar os alertas",
} as const

export const ALERT_EMPTY_STATES: Record<AlertTab, { titulo: string; descricao: string }> = {
    abertos: { titulo: "Nenhum alerta aberto", descricao: "Tudo em dia. Quando algo passar do prazo, o alerta aparece aqui." },
    resolvidos: { titulo: "Nenhum alerta resolvido", descricao: "Os alertas resolvidos à mão e os que fecharam sozinhos aparecem aqui." },
    ignorados: { titulo: "Nenhum alerta ignorado", descricao: "Os alertas ignorados ficam aqui, com o motivo." },
}
