/** Conversões do Marketing (ZC-95): vocabulário e parâmetros de operação. Módulo PURO: tela e servidor. */

export const CONVERSION_FACTS = ["criacao_lead", "entrada_coluna", "compromisso", "primeira_cotacao", "venda"] as const
export type ConversionFact = (typeof CONVERSION_FACTS)[number]

export const FACT_LABELS: Record<ConversionFact, string> = {
    criacao_lead: "Lead criado",
    entrada_coluna: "Entrada em uma coluna do funil",
    compromisso: "Compromisso agendado",
    primeira_cotacao: "Primeira cotação",
    venda: "Venda com cotação aceita",
}
export const FACT_HINTS: Record<ConversionFact, string> = {
    criacao_lead: "Registrar quando um lead for criado no funil, por qualquer caminho.",
    entrada_coluna: "Registrar quando o lead entrar na coluna escolhida pela primeira vez, movido ou criado nela.",
    compromisso: "Registrar quando um compromisso do tipo escolhido for agendado e estiver vinculado a uma oportunidade.",
    primeira_cotacao: "Registrar quando a primeira cotação da oportunidade for criada.",
    venda: "Registrar quando o lead for convertido com uma cotação aceita, pelo total dos itens aceitos.",
}

/** Acontecimentos que apontam para um cadastro da empresa. */
export type ReferenceKind = "coluna" | "tipo_compromisso"
export const REFERENCE_OF: Partial<Record<ConversionFact, ReferenceKind>> = { entrada_coluna: "coluna", compromisso: "tipo_compromisso" }

/** Sugestões opcionais: só preenchem o formulário, nada nasce ativo sozinho. */
export const EVENT_SUGGESTIONS: ReadonlyArray<{ id: string; nome: string; acontecimento: ConversionFact }> = [
    { id: "lead", nome: "Lead recebido", acontecimento: "criacao_lead" },
    { id: "qualificado", nome: "Lead qualificado", acontecimento: "entrada_coluna" },
    { id: "demonstracao", nome: "Demonstração agendada", acontecimento: "compromisso" },
    { id: "oportunidade", nome: "Oportunidade", acontecimento: "primeira_cotacao" },
    { id: "venda", nome: "Venda", acontecimento: "venda" },
]

export const DEFINITION_STATUSES = ["ativo", "desativado", "atencao", "indisponivel"] as const
export type DefinitionStatus = (typeof DEFINITION_STATUSES)[number]
export const DEFINITION_STATUS_LABELS: Record<DefinitionStatus, string> = { ativo: "Ativo", desativado: "Desativado", atencao: "Requer atenção", indisponivel: "Indisponível" }

/**
 * Situação do processamento de uma ocorrência em um destino. De `validado` a `atribuido`, só destinos externos, como
 * `aguardando` (depende de comprovação, prazo ou nova tentativa), `expirado` (passou do prazo da plataforma) e `incerto` (ela pode ter recebido).
 */
export const DELIVERY_STATUSES = ["pendente", "aguardando", "simulado", "validado", "enviado", "aceito", "processando", "processado", "processado_avisos", "atribuido", "bloqueado", "expirado", "incerto", "falha", "cancelado", "substituido"] as const
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number]
export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
    pendente: "Pendente",
    aguardando: "Aguardando",
    simulado: "Simulado",
    validado: "Validado",
    enviado: "Enviado",
    aceito: "Recebido pela plataforma",
    processando: "Em processamento",
    processado: "Processado",
    processado_avisos: "Processado com avisos",
    atribuido: "Atribuído",
    bloqueado: "Bloqueado",
    expirado: "Prazo encerrado",
    incerto: "Resultado incerto",
    falha: "Falha",
    cancelado: "Cancelado",
    substituido: "Substituído",
}

export const IMPEDIMENTS = [
    "plano_indisponivel",
    "marketing_desligado",
    "evento_desativado",
    "contato_nao_identificado",
    "atribuicao_desabilitada",
    "atribuicao_ausente",
    "compartilhamento_desabilitado",
    "compartilhamento_ausente",
    "autorizacao_em_conflito",
    "autorizacao_encerrada",
    "autorizacao_expirada",
    // Google Ads (ZC-98).
    "conexao_indisponivel",
    "envio_pausado",
    "vinculo_alterado",
    "autoridade_ausente",
    "origem_fora_do_vinculo",
    "origem_ambigua",
    "sinais_insuficientes",
    "contagem_incompativel",
    "termos_pendentes",
    "clique_fora_da_janela",
    "enviada_por_unificada",
    "envio_incerto",
    // Destinos externos (ZC-100).
    "sem_comprovacao",
    "outro_canal",
    "canal_incompativel",
    "origem_incompativel",
    "clique_ausente",
    "vinculo_inconclusivo",
    "evidencia_indisponivel",
    "interacao_divergente",
    "conta_divergente",
    "numero_divergente",
    "mensagem_divergente",
    "anunciante_nao_comprovado",
    "anunciante_divergente",
    "numero_indisponivel",
    "vinculo_pausado",
    "vinculo_atencao",
    "valor_ausente",
    "prazo_vencido",
    "ja_transmitido",
    "revisao_transmitida",
    "resultado_incerto",
    "formulario_teste", "formulario_ausente", "formulario_invalido", "formulario_ambiguo", "formulario_data", "formulario_configuracao", "estagio_anterior", "estagio_ordem",
] as const
export type Impediment = (typeof IMPEDIMENTS)[number]
export const IMPEDIMENT_LABELS: Record<Impediment, string> = {
    plano_indisponivel: "O plano da empresa não incluía Marketing.",
    marketing_desligado: "O Marketing estava desligado quando o fato aconteceu ou foi avaliado.",
    evento_desativado: "O evento foi desativado antes da avaliação.",
    contato_nao_identificado: "Não há um contato único ligado a esta oportunidade.",
    atribuicao_desabilitada: "A atribuição publicitária não está habilitada em Configurações › Marketing.",
    atribuicao_ausente: "O contato não tinha autorização de atribuição válida quando o fato aconteceu.",
    compartilhamento_desabilitado: "O compartilhamento com plataformas não está habilitado em Configurações › Marketing.",
    compartilhamento_ausente: "O contato não tinha autorização de compartilhamento válida quando o fato aconteceu.",
    autorizacao_em_conflito: "Há manifestações divergentes do contato: registre uma nova.",
    autorizacao_encerrada: "A autorização do contato foi encerrada.",
    autorizacao_expirada: "A autorização do contato expirou.",
    conexao_indisponivel: "A conexão com o Google precisa ser refeita em Configurações › Marketing › Google Ads.",
    envio_pausado: "O vínculo deste evento com o Google Ads está pausado.",
    vinculo_alterado: "O vínculo mudou de conta ou de ação depois deste acontecimento.",
    autoridade_ausente: "Quem ativou ou pediu este envio não tem mais permissão para isso. Outra pessoa autorizada precisa refazer a ação.",
    origem_fora_do_vinculo: "A oportunidade não veio da origem escolhida neste vínculo.",
    origem_ambigua: "A oportunidade tem visitas de origens ligadas a contas diferentes. Revise os vínculos deste evento.",
    sinais_insuficientes: "Não há clique do Google nem dado do contato autorizado e suficiente para o envio.",
    contagem_incompativel: "A ação conta uma conversão por clique e este tipo de clique exige contar todas. Ajuste a ação no Google Ads.",
    termos_pendentes: "Sem clique do Google, o envio depende do telefone do contato, que a conta do Google Ads não aceita. Ative as conversões otimizadas para leads no Google Ads e atualize as contas.",
    clique_fora_da_janela: "Passou o prazo do Google para associar este acontecimento ao clique.",
    enviada_por_unificada: "Este marco já foi enviado por outra oportunidade que foi unificada com esta.",
    envio_incerto: "O Google pode já ter recebido este marco. Confira antes de enviar de novo.",
    sem_comprovacao: "Falta comprovar em qual conversa do WhatsApp o resultado aconteceu.",
    outro_canal: "O resultado aconteceu fora do WhatsApp.",
    canal_incompativel: "A conversa é do WhatsApp Web, que não informa a origem do anúncio.",
    origem_incompativel: "A interação não veio de um anúncio que abre conversa no WhatsApp.",
    clique_ausente: "A Meta não informou o identificador do clique no anúncio.",
    vinculo_inconclusivo: "Não é possível confirmar o anunciante deste número.",
    evidencia_indisponivel: "O identificador do clique venceu ou foi eliminado.",
    interacao_divergente: "A interação com o anúncio não corresponde a esta oportunidade e conversa.",
    conta_divergente: "A conta do WhatsApp que recebeu o clique não é a do vínculo.",
    numero_divergente: "A conversa é de outro número de WhatsApp.",
    mensagem_divergente: "A mensagem escolhida não está entre o anúncio e o resultado.",
    anunciante_nao_comprovado: "Não foi possível confirmar de qual conta de anúncios veio o clique.",
    anunciante_divergente: "O clique veio de um anúncio de outra conta.",
    numero_indisponivel: "O número do vínculo foi removido ou está desativado.",
    vinculo_pausado: "O vínculo está pausado.",
    vinculo_atencao: "O vínculo com a Meta requer atenção.",
    valor_ausente: "A compra não tem valor ou moeda válidos.",
    prazo_vencido: "Passou o prazo da Meta para receber este resultado.",
    ja_transmitido: "Este resultado já foi enviado à Meta.",
    revisao_transmitida: "Uma versão anterior deste resultado já foi enviada à Meta.",
    formulario_teste: "Este recebimento foi usado em teste externo e não entra na transmissão comercial.",
    formulario_ausente: "Não há uma submissão nativa comprovada. Confira a origem e a validade da evidência.",
    formulario_invalido: "O identificador não corresponde ao recebimento. Confira a página e o formulário.",
    formulario_ambiguo: "Há mais de uma submissão possível. Revise o vínculo original antes de reprocessar.",
    formulario_data: "Confira as datas: o estágio deve ocorrer depois da geração do lead na Meta.",
    formulario_configuracao: "Revise a conexão e os eventos em Formulários da Meta. Alterações valem para os próximos fatos.",
    estagio_anterior: "Aguardando o estágio anterior. Confira a primeira pendência na jornada.",
    estagio_ordem: "A sequência registrada diverge da ordem configurada. Revise os estágios.",
    resultado_incerto: "A Meta pode já ter recebido este resultado.",
}

export const REVISION_KINDS = ["registro", "cancelamento", "restauracao"] as const
export type RevisionKind = (typeof REVISION_KINDS)[number]
export const REVISION_KIND_LABELS: Record<RevisionKind, string> = { registro: "Registro", cancelamento: "Cancelamento", restauracao: "Novo registro" }

export const REVISION_REASONS = ["fato", "venda_reaberta", "reconversao", "compromisso_cancelado", "compromisso_alterado", "compromisso_vinculado"] as const
export type RevisionReason = (typeof REVISION_REASONS)[number]
export const REVISION_REASON_LABELS: Record<RevisionReason, string> = {
    fato: "Fato reconhecido",
    venda_reaberta: "Venda reaberta",
    reconversao: "Lead convertido de novo",
    compromisso_cancelado: "Compromisso cancelado",
    compromisso_alterado: "O compromisso deixou de corresponder ao evento",
    compromisso_vinculado: "O compromisso voltou a corresponder ao evento",
}

/** O que uma plataforma externa precisaria fazer com a revisão. Se ela consegue, quem diz é o conector. */
export const EXTERNAL_ADJUSTMENTS = ["nenhum", "cancelamento", "substituicao"] as const
export type ExternalAdjustment = (typeof EXTERNAL_ADJUSTMENTS)[number]

export const CONVERSION_CURRENCY = "BRL"
export const CONVERSIONS_PAGE_SIZE = 10

export const SIMULATION_NOTICE = "Simulação local: nenhum dado é enviado às plataformas de anúncios."

/** Nas telas com o histórico real (ZC-100): a avaliação é do CRM e o envio depende do destino. */
export const LOCAL_EVALUATION_NOTICE = "A avaliação é feita no CRM. Só há envio nos destinos que a empresa ativou."

/** Parâmetros da rotina `marketing-conversoes`. */
export const PROCESSING = {
    /** Por fila e por rodada. */
    lote: 100,
    orcamentoMs: 30_000,
    reservaMs: 2 * 60_000,
    esperaInicialMs: 60_000,
    esperaMaximaMs: 60 * 60_000,
    maxTentativas: 20,
} as const

/** Data do marco no compromisso: segue o prazo da jornada, contado dela mesma. */
export const APPOINTMENT_MARK_PATH = "marketing.validoEm"
