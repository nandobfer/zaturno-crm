import type { ConversionFact, DeliveryStatus, Impediment } from "../../constants"

/** Meta Ads — WhatsApp (ZC-100): vocabulário do conector de anúncios Click-to-WhatsApp. Módulo PURO: tela e servidor. */

export const META_WHATSAPP_CHANNEL = "meta_whatsapp"
export const META_WHATSAPP_LABEL = "Meta Ads — WhatsApp"

/** Versão própria da API publicitária: não segue a da integração de atendimento. */
export const META_ADS_API_VERSION = "v27.0"
/** Limite de cada chamada à API publicitária. */
export const META_HTTP_TIMEOUT_MS = 20_000
/** Prazo documentado entre o fato e o envio. */
export const META_WINDOW_DAYS = 7
export const META_REQUIRED_PERMISSIONS = ["whatsapp_business_management", "whatsapp_business_manage_events"] as const

export const META_EVENTS = ["QualifiedLead", "Purchase"] as const
export type MetaEvent = (typeof META_EVENTS)[number]
export const META_EVENT_LABELS: Record<MetaEvent, string> = { QualifiedLead: "Lead qualificado", Purchase: "Compra" }
/** Fato do CRM que cada evento da Meta aceita, seja qual for o nome dado pela empresa. */
export const META_EVENT_FACT: Record<MetaEvent, ConversionFact> = { QualifiedLead: "entrada_coluna", Purchase: "venda" }

export const CONNECTION_MODES = ["simulacao", "transmissao", "pausado"] as const
export type ConnectionMode = (typeof CONNECTION_MODES)[number]
export const CONNECTION_MODE_LABELS: Record<ConnectionMode, string> = { simulacao: "Simulação local", transmissao: "Transmitindo", pausado: "Pausado" }

export const CHECK_KEYS = ["numero", "conta_whatsapp", "conjunto_dados", "conta_anuncios", "permissoes"] as const
export type CheckKey = (typeof CHECK_KEYS)[number]
export const CHECK_LABELS: Record<CheckKey, string> = {
    numero: "Número ligado à conta do WhatsApp",
    conta_whatsapp: "Conjunto de dados ligado à conta do WhatsApp",
    conjunto_dados: "Acesso ao conjunto de dados",
    conta_anuncios: "Conta de anúncios ligada ao conjunto de dados",
    permissoes: "Permissões da credencial",
}
/** `nao_comprovado`: a Meta não permitiu confirmar; o vínculo fica pendente de revisão. */
export const CHECK_RESULTS = ["ok", "divergente", "nao_comprovado"] as const
export type CheckResult = (typeof CHECK_RESULTS)[number]
export const CHECK_RESULT_LABELS: Record<CheckResult, string> = { ok: "Confirmado", divergente: "Não corresponde", nao_comprovado: "Não foi possível confirmar" }

export const ATTENTION_CODES = ["credencial_invalida", "permissao_negada", "associacao_invalida"] as const
export type AttentionCode = (typeof ATTENTION_CODES)[number]
export const ATTENTION_LABELS: Record<AttentionCode, string> = {
    credencial_invalida: "A Meta recusou a credencial publicitária. Reconecte com um token válido.",
    permissao_negada: "A credencial não tem permissão para enviar eventos. Revise as permissões e reconecte.",
    associacao_invalida: "A Meta não confirmou a ligação entre os ativos. Revise os dados do vínculo e verifique de novo.",
}

/** Motivo técnico, sem o texto devolvido pela Meta. */
export const SEND_REASONS = ["recusado", "limite", "rede", "sem_confirmacao", "interrompido", "credencial_invalida", "permissao_negada"] as const
export type SendReason = (typeof SEND_REASONS)[number]
export const SEND_REASON_LABELS: Record<SendReason, string> = {
    recusado: "A Meta recusou o evento.",
    limite: "A Meta limitou as chamadas. O envio será repetido.",
    rede: "Não foi possível chegar à Meta. O envio será repetido.",
    sem_confirmacao: "A Meta não confirmou se recebeu.",
    interrompido: "O envio foi interrompido antes da confirmação.",
    credencial_invalida: ATTENTION_LABELS.credencial_invalida,
    permissao_negada: ATTENTION_LABELS.permissao_negada,
}

export const EVIDENCE_CHANNELS = ["whatsapp", "outro"] as const
export type EvidenceChannel = (typeof EVIDENCE_CHANNELS)[number]

export const DISPATCH_STATES = ["livre", "transmitindo", "aceita", "incerta"] as const
export type DispatchState = (typeof DISPATCH_STATES)[number]
/** Depois disto, um envio sem resposta gravada é dado como interrompido. Maior que o limite da chamada. */
export const DISPATCH_STALE_MS = 2 * 60_000

/** Aceito, incerto e prazo encerrado nunca voltam para a fila pelo reprocessamento. */
export const REPROCESSABLE: readonly DeliveryStatus[] = ["bloqueado", "falha"]

/** O que fazer em cada impedimento: a mesma orientação na tela e no Assistente. */
export const IMPEDIMENT_GUIDANCE: Partial<Record<Impediment, string>> = {
    plano_indisponivel: "Revise o plano da empresa.",
    marketing_desligado: "Ligue o Marketing em Configurações › Marketing. Fatos anteriores não são recuperados.",
    evento_desativado: "Ative o evento em Configurações › Marketing › Conversões. Vale para os próximos fatos.",
    contato_nao_identificado: "Confira o contato ligado à oportunidade.",
    compartilhamento_desabilitado: "Habilite o compartilhamento em Configurações › Marketing.",
    sem_comprovacao: "Informe em qual mensagem o cliente confirmou o resultado.",
    mensagem_divergente: "Comprove de novo com uma mensagem do cliente entre o anúncio e o resultado.",
    anunciante_nao_comprovado: "Confira se a credencial do vínculo pode ler os anúncios da conta e reprocesse, dentro do prazo.",
    anunciante_divergente: "Este resultado pertence a outra conta de anúncios e não é enviado por este vínculo.",
    numero_indisponivel: "Reative o número em Configurações › WhatsApp ou escolha outro no vínculo.",
    vinculo_inconclusivo: "O número atende mais de uma empresa e a Meta não identifica o anunciante. O atendimento segue normalmente.",
    conta_divergente: "Revise o número e a conta do WhatsApp do vínculo.",
    vinculo_pausado: "Ative a transmissão do vínculo e reprocesse, dentro do prazo.",
    vinculo_atencao: "Corrija o vínculo em Configurações › Marketing › Meta Ads — WhatsApp.",
    resultado_incerto: "Confira no Gerenciador de Eventos da Meta se o evento chegou e registre o resultado.",
    revisao_transmitida: "A versão anterior já foi enviada. Se precisar, corrija direto na Meta.",
    valor_ausente: "Confira os itens aceitos da cotação.",
}

export const META_SHARING_NOTICE = "São enviados só o evento, a data, o identificador do clique no anúncio, a conta do WhatsApp e, na compra, o valor. Nenhum nome, telefone ou conteúdo de conversa."
