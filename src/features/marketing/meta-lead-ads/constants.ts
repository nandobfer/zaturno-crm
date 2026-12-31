/** Formulários da Meta (ZC-96): vocabulário das conexões, do mapeamento, da distribuição e dos recebimentos. Módulo PURO. */

export const RECEIPT_STATES = ["recebido", "processando", "retentativa", "vinculado", "reconexao", "mapeamento", "identificacao", "destino", "opt_out", "expirado", "cancelado"] as const
export type ReceiptState = (typeof RECEIPT_STATES)[number]

export const RECEIPT_STATE_LABELS: Record<ReceiptState, string> = {
    recebido: "Aguardando consulta",
    processando: "Processando",
    retentativa: "Aguardando nova tentativa",
    vinculado: "No funil",
    reconexao: "Aguardando reconexão",
    mapeamento: "Revisar mapeamento",
    identificacao: "Identificação insuficiente",
    destino: "Destino indisponível",
    opt_out: "Bloqueado por opt-out",
    expirado: "Expirado",
    cancelado: "Cancelado",
}

/** Param até alguém corrigir a causa; a recuperação os devolve à fila. */
export const BLOCKED_STATES = ["reconexao", "mapeamento", "identificacao", "destino"] as const satisfies readonly ReceiptState[]
export type BlockedState = (typeof BLOCKED_STATES)[number]
/** Encerrados: não voltam à fila (o vinculado só volta para completar a ficha ou a origem, sem criar oportunidade). */
export const FINAL_STATES = ["vinculado", "opt_out", "expirado", "cancelado"] as const satisfies readonly ReceiptState[]
export type FinalState = (typeof FINAL_STATES)[number]

/** Categorias fixas do que segurou um recebimento: o texto da tela e, em `metrica`, o rótulo da telemetria. */
export const RECEIPT_REASONS = {
    pagina_desconectada: { metrica: "acesso", texto: "A página está desconectada ou precisa ser reconectada." },
    acesso_recusado: { metrica: "acesso", texto: "A Meta recusou o acesso ao lead. Reconecte a página e confira o acesso aos leads no Gerenciador de Negócios." },
    lead_indisponivel: { metrica: "acesso", texto: "A Meta não encontrou o lead ou não liberou a leitura dele. Confira o acesso aos leads e tente de novo." },
    formulario_sem_configuracao: { metrica: "mapeamento", texto: "O formulário não tem configuração. Configure o destino e os campos." },
    estrutura_alterada: { metrica: "mapeamento", texto: "O formulário mudou na Meta. Revise o mapeamento e salve de novo." },
    identificacao_insuficiente: { metrica: "identificacao", texto: "Faltam nome e celular válidos ou um CPF/CNPJ já cadastrado para identificar a pessoa." },
    identidade_ambigua: { metrica: "identificacao", texto: "O celular e o documento apontam para cadastros diferentes. Corrija o cadastro e tente de novo." },
    identidade_divergente: { metrica: "identificacao", texto: "Os dados do formulário não identificam mais o cliente desta oportunidade: a ficha não foi alterada. Confira o mapeamento e o cadastro e tente de novo." },
    coluna_indisponivel: { metrica: "destino", texto: "A coluna de destino não existe mais ou não aceita criação." },
    filial_indisponivel: { metrica: "destino", texto: "A filial de destino falta ou está inativa." },
    vendedor_indisponivel: { metrica: "destino", texto: "Nenhum vendedor configurado pode receber oportunidades desta filial." },
    marketing_indisponivel: { metrica: "temporaria", texto: "O Marketing está desligado ou fora do plano." },
    falha_temporaria: { metrica: "temporaria", texto: "Falha temporária. O Zaturno tenta de novo sozinho." },
    opt_out: { metrica: "opt_out", texto: "A pessoa pediu para não receber contato: nada foi criado." },
    opt_out_ficha: { metrica: "opt_out", texto: "A pessoa pediu para não receber contato depois da oportunidade: a ficha não foi completada." },
    formulario_divergente: { metrica: "mapeamento", texto: "O lead pertence a outro formulário." },
    prazo_encerrado: { metrica: "expirado", texto: "O prazo de recuperação acabou e os dados de recuperação foram apagados." },
} as const
export type ReceiptReason = keyof typeof RECEIPT_REASONS

export const PAGE_STATES = ["operacional", "reconectar", "desconectada"] as const
export type PageState = (typeof PAGE_STATES)[number]
export const PAGE_STATE_LABELS: Record<PageState, string> = { operacional: "Conectada", reconectar: "Reconexão necessária", desconectada: "Desconectada" }

export const DISTRIBUTIONS = ["carteira", "fixo", "rodizio", "sem_responsavel"] as const
export type Distribution = (typeof DISTRIBUTIONS)[number]
export const DISTRIBUTION_LABELS: Record<Distribution, string> = {
    carteira: "Vendedor da carteira",
    fixo: "Vendedor definido",
    rodizio: "Rodízio",
    sem_responsavel: "Sem responsável",
}
/** O que fazer quando o cliente não tem vendedor de carteira disponível. */
export const FALLBACK_DISTRIBUTIONS = ["fixo", "rodizio", "sem_responsavel"] as const satisfies readonly Distribution[]
export type FallbackDistribution = (typeof FALLBACK_DISTRIBUTIONS)[number]

/** Campos fixos do cadastro que uma pergunta pode preencher; os personalizados usam `campo:<chave>`. */
export const FIXED_TARGETS = ["nome", "celular", "telefone", "email", "documento", "razaoSocial", "nomeFantasia", "cidade", "uf"] as const
export type FixedTarget = (typeof FIXED_TARGETS)[number]
export const FIXED_TARGET_LABELS: Record<FixedTarget, string> = {
    nome: "Nome do contato",
    celular: "Celular",
    telefone: "Telefone fixo",
    email: "E-mail",
    documento: "CPF ou CNPJ",
    razaoSocial: "Razão social",
    nomeFantasia: "Nome fantasia",
    cidade: "Cidade",
    uf: "Estado (UF)",
}
export const CUSTOM_TARGET_PREFIX = "campo:"

/** Permissões que a página precisa conceder para os formulários funcionarem. */
export const REQUIRED_SCOPES = ["pages_show_list", "pages_read_engagement", "pages_manage_metadata", "leads_retrieval"] as const

export const LEAD_ADS = {
    corpoMaximoBytes: 1024 * 1024,
    lote: 50,
    /** A estrutura do formulário é relida na Meta quando a cópia passa disto. */
    estruturaMs: 10 * 60_000,
    reservaMs: 2 * 60_000,
    orcamentoMs: 40_000,
    esperaInicialMs: 60_000,
    esperaMaximaMs: 6 * 3_600_000,
    /** D4: dados de recuperação cifrados, por no máximo 7 dias. */
    recuperacaoDias: 7,
    /** Controle de repetição, sem respostas nem identidade em claro: bem acima da janela de reentrega da Meta. */
    controleDias: 90,
    autorizacaoMs: 10 * 60_000,
} as const

export const LEAD_ADS_UPDATED_EVENT = "marketing-lead-ads-updated"

/** Autoria dos registros gravados pelo recebimento. */
export const LEAD_ADS_ACTOR = { id: "formularios-meta", nome: "Formulários da Meta" } as const
