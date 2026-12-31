/** Google Ads (ZC-98): vocabulário, textos e limites oficiais. Módulo PURO: tela e servidor. */

export const GOOGLE_ADS_CHANNEL = "google_ads"
/** Endereço de retorno da autorização, cadastrado uma vez no aplicativo do Google Cloud. */
export const GOOGLE_ADS_CALLBACK_PATH = "/api/integrations/marketing/google-ads/callback"
/** Prende o retorno do Google ao navegador que começou a autorização. */
export const GOOGLE_ADS_SESSION_COOKIE = "zaturno_google_ads"

export const AUTHORIZATION_RETURNS = {
    conectado: "Conta do Google conectada",
    cancelado: "A autorização não foi concluída no Google.",
    permissoes: "Faltaram permissões. Conecte de novo e mantenha todas as opções marcadas na tela do Google.",
    conta_diferente: "Reconecte com a mesma conta Google de antes. Para usar outra, crie uma nova conexão.",
    erro: "Não foi possível concluir a conexão. Tente de novo.",
} as const
export type AuthorizationReturn = keyof typeof AUTHORIZATION_RETURNS

export const GOOGLE_ADS_SCOPES = ["https://www.googleapis.com/auth/datamanager", "https://www.googleapis.com/auth/adwords"] as const

export const CONNECTION_STATUSES = ["ativa", "reconectar", "revogada"] as const
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number]
export const CONNECTION_STATUS_LABELS: Record<ConnectionStatus, string> = { ativa: "Conectada", reconectar: "Reconectar", revogada: "Desconectada" }

export const ORIGIN_KINDS = ["sites", "site", "formulario"] as const
export type OriginKind = (typeof ORIGIN_KINDS)[number]
export const ORIGIN_KIND_LABELS: Record<OriginKind, string> = { sites: "Todos os sites", site: "Um site", formulario: "Um formulário" }

/** O que o vínculo faz com os acontecimentos novos. A validação externa é sempre uma ação avulsa. */
export const MAPPING_MODES = ["simulacao", "transmissao"] as const
export type MappingMode = (typeof MAPPING_MODES)[number]

export const MAPPING_STATUSES = ["simulando", "enviando", "pausado", "atencao"] as const
export type MappingStatus = (typeof MAPPING_STATUSES)[number]
export const MAPPING_STATUS_LABELS: Record<MappingStatus, string> = { simulando: "Simulação local", enviando: "Envio ativo", pausado: "Pausado", atencao: "Requer atenção" }

export const MAPPING_PROBLEMS = ["destino_recusado", "acesso_negado", "termos_pendentes", "autoridade_ausente"] as const
export type MappingProblem = (typeof MAPPING_PROBLEMS)[number]
export const MAPPING_PROBLEM_LABELS: Record<MappingProblem, string> = {
    destino_recusado: "O Google recusou a conta ou a ação de conversão. Atualize as contas e confira a ação.",
    acesso_negado: "A conexão não tem acesso a esta conta ou as APIs não estão habilitadas no projeto do Google Cloud.",
    termos_pendentes: "Aceite os termos de dados do cliente e ative as conversões otimizadas para leads na conta do Google Ads.",
    autoridade_ausente: "Quem ativou o envio não tem mais permissão para isso. Outra pessoa autorizada precisa ativar de novo.",
}

/** `nova_tentativa` repete sozinho; `vinculo` depende de corrigir a configuração; `definitiva` encerra. */
export type ReasonClass = "nova_tentativa" | "vinculo" | "definitiva"
export const SEND_REASONS = {
    clique_recente: { classe: "nova_tentativa", texto: "O clique ainda é muito recente para o Google. Uma nova tentativa está programada." },
    acao_recente: { classe: "nova_tentativa", texto: "A ação de conversão foi criada há pouco. O Google pede de 4 a 6 horas de preparação." },
    instabilidade: { classe: "nova_tentativa", texto: "O Google está indisponível no momento. Uma nova tentativa está programada." },
    limite_minuto: { classe: "nova_tentativa", texto: "O limite de chamadas por minuto do Google foi atingido." },
    limite_diario: { classe: "nova_tentativa", texto: "O limite diário do Google foi atingido. O envio continua quando ele for renovado." },
    clique_vencido: { classe: "definitiva", texto: "O clique é mais antigo do que a janela da ação permite." },
    clique_invalido: { classe: "definitiva", texto: "O Google não reconheceu o clique." },
    clique_outra_conta: { classe: "definitiva", texto: "O clique pertence a outra conta do Google Ads." },
    antes_do_clique: { classe: "definitiva", texto: "O acontecimento é anterior ao clique no anúncio." },
    evento_vencido: { classe: "definitiva", texto: "O acontecimento é mais antigo do que o Google aceita." },
    duplicada: { classe: "definitiva", texto: "O Google já tinha esta conversão." },
    consentimento_recusado: { classe: "definitiva", texto: "O Google não aceitou o consentimento informado para esta conta." },
    termos_pendentes: { classe: "vinculo", texto: MAPPING_PROBLEM_LABELS.termos_pendentes },
    contagem_incompativel: { classe: "vinculo", texto: "A ação conta uma conversão por clique e este tipo de clique exige contar todas." },
    destino_recusado: { classe: "vinculo", texto: MAPPING_PROBLEM_LABELS.destino_recusado },
    acesso_negado: { classe: "vinculo", texto: MAPPING_PROBLEM_LABELS.acesso_negado },
    dados_recusados: { classe: "definitiva", texto: "O Google recusou os dados deste acontecimento." },
    sem_confirmacao: { classe: "definitiva", texto: "O Google pode ter recebido este acontecimento, mas não confirmou. Confira no Google Ads antes de enviar de novo." },
    processamento_sem_retorno: { classe: "definitiva", texto: "O Google não informou o resultado deste acontecimento em 24 horas." },
} as const satisfies Record<string, { classe: ReasonClass; texto: string }>
export type SendReason = keyof typeof SEND_REASONS
export const SEND_REASON_CODES = Object.keys(SEND_REASONS) as SendReason[]

export const SEND_WARNINGS = {
    campo_ignorado: "O Google ignorou uma informação opcional deste acontecimento.",
    aviso_do_lote: "O Google informou um aviso no lote, sem dizer a qual acontecimento ele se refere.",
    horario_do_clique: "O horário exato do clique não é conhecido: os prazos foram conferidos pela data da visita ao site.",
} as const
export type SendWarning = keyof typeof SEND_WARNINGS
export const SEND_WARNING_CODES = Object.keys(SEND_WARNINGS) as SendWarning[]

/** Situações em que uma pessoa pode pedir uma nova avaliação ou envio. */
export const RETRYABLE_STATUSES = ["aguardando", "simulado", "bloqueado", "falha", "incerto"] as const
/** O Google recebeu ou pode ter recebido. */
export const TRANSMITTED_STATUSES = ["enviado", "aceito", "processando", "processado", "processado_avisos", "incerto"] as const

export const EXTERNAL_VALIDATION_NOTICE = "Os dados deste acontecimento saem do CRM e são verificados pelo Google. Nenhuma conversão é registrada."
export const PRIMARY_ACTION_NOTICE = "Comece por uma ação secundária: ela só mede. Uma ação primária, ou usada numa meta personalizada, pode mudar os lances das campanhas."
export const SHARED_DATA = "identificador do clique, telefone protegido (só com conversões otimizadas), data, valor e moeda do acontecimento"
export const GOOGLE_ADS_NOTICE = "Processado não quer dizer atribuído: quem decide se a conversão veio de um anúncio é o Google Ads."

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Limites oficiais da Data Manager API e do Google Ads, conferidos em 12/2026. */
export const GOOGLE_LIMITS = {
    cliqueDias: 90,
    eclDias: 63,
    porMinuto: 300,
    porDia: 100_000,
} as const

export const GOOGLE_PROCESSING = {
    /** Abaixo do máximo oficial de 2.000 por requisição. */
    lote: 100,
    /** Lotes por empresa em cada rodada: ninguém ocupa a cota do aplicativo sozinho. */
    lotesPorEmpresa: 3,
    orcamentoMs: 40_000,
    timeoutMs: 20_000,
    reservaMs: 2 * MINUTE,
    esperaCliqueMs: 6 * HOUR,
    primeiraConsultaMs: 30 * MINUTE,
    multiplicador: 1.3,
    consultaMaximaMs: 60 * MINUTE,
    limiteConsultaMs: 24 * HOUR,
    maxFalhas: 10,
    oauthMs: 10 * MINUTE,
} as const
