import type { ConversionFact, Impediment } from "../../constants"

export * from "../meta/constants"

/** Meta Ads — WhatsApp (ZC-100): vocabulário do conector de anúncios Click-to-WhatsApp. Módulo PURO: tela e servidor. */

export const META_WHATSAPP_CHANNEL = "meta_whatsapp"
export const META_WHATSAPP_LABEL = "Meta Ads — WhatsApp"

export const META_REQUIRED_PERMISSIONS = ["whatsapp_business_management", "whatsapp_business_manage_events"] as const

export const META_EVENTS = ["QualifiedLead", "Purchase"] as const
export type MetaEvent = (typeof META_EVENTS)[number]
export const META_EVENT_LABELS: Record<MetaEvent, string> = { QualifiedLead: "Lead qualificado", Purchase: "Compra" }
/** Fato do CRM que cada evento da Meta aceita, seja qual for o nome dado pela empresa. */
export const META_EVENT_FACT: Record<MetaEvent, ConversionFact> = { QualifiedLead: "entrada_coluna", Purchase: "venda" }

export const CHECK_KEYS = ["numero", "conta_whatsapp", "conjunto_dados", "conta_anuncios", "permissoes"] as const
export type CheckKey = (typeof CHECK_KEYS)[number]
export const CHECK_LABELS: Record<CheckKey, string> = {
    numero: "Número ligado à conta do WhatsApp",
    conta_whatsapp: "Conjunto de dados ligado à conta do WhatsApp",
    conjunto_dados: "Acesso ao conjunto de dados",
    conta_anuncios: "Conta de anúncios ligada ao conjunto de dados",
    permissoes: "Permissões da credencial",
}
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
