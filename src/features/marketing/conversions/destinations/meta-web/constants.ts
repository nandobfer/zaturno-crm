import type { ConversionFact } from "../../constants"
import type { ConversionChannel } from "../../destination-contract"
import { CONNECTION_MODES, type EvidenceChannel } from "../meta/constants"

export * from "../meta/constants"

/** Meta Ads (ZC-99): vocabulário do conector de sites e eventos do CRM. Módulo PURO: tela e servidor. */

export const META_WEB_CHANNEL = "meta_web"
export const META_WEB_LABEL = "Meta Ads"

/** `revogado`: sem credencial e sem volta; o histórico permitido fica. */
export const WEB_CONNECTION_MODES = [...CONNECTION_MODES, "revogado"] as const
export type WebConnectionMode = (typeof WEB_CONNECTION_MODES)[number]
export const WEB_CONNECTION_MODE_LABELS: Record<WebConnectionMode, string> = { simulacao: "Simulação local", transmissao: "Transmitindo", pausado: "Pausado", revogado: "Revogado" }

export const PIXEL_MODES = ["ausente", "existente"] as const
export type PixelMode = (typeof PIXEL_MODES)[number]
export const PIXEL_MODE_LABELS: Record<PixelMode, string> = { ausente: "O site não usa o Pixel", existente: "O site já usa o Pixel" }
/** Depois disto a Meta não reconhece mais o mesmo evento do Pixel e do servidor. */
export const PIXEL_WINDOW_MS = 48 * 3_600_000

/** Eventos padrão oferecidos na tela; qualquer outro nome válido entra como evento personalizado. */
export const STANDARD_EVENTS = ["Lead", "Contact", "Schedule", "CompleteRegistration", "SubmitApplication", "Purchase"] as const
/** Todos os eventos padrão do Pixel; fora daqui o disparo é o de evento personalizado. */
export const PIXEL_STANDARD_EVENTS: readonly string[] = ["AddPaymentInfo", "AddToCart", "AddToWishlist", "CompleteRegistration", "Contact", "CustomizeProduct", "Donate", "FindLocation", "InitiateCheckout", "Lead", "PageView", "Purchase", "Schedule", "Search", "StartTrial", "SubmitApplication", "Subscribe", "ViewContent"]
/** Chave comum com o Pixel, como estava quando o envio foi avaliado. */
export const PIXEL_KEY_STATES = ["presente", "ausente", "divergente", "nao_se_aplica"] as const
export type PixelKeyState = (typeof PIXEL_KEY_STATES)[number]
export const PURCHASE_EVENT = "Purchase"
/** Nome aceito num evento personalizado. */
export const EVENT_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{1,49}$/

/** Só preenche o formulário; a empresa pode trocar. */
export const SUGGESTED_EVENT: Record<ConversionFact, string> = {
    submissao_site: "Lead",
    criacao_lead: "Lead",
    entrada_coluna: "QualifiedLead",
    compromisso: "Schedule",
    primeira_cotacao: "QuoteCreated",
    venda: PURCHASE_EVENT,
}

export const WEB_CHECK_KEYS = ["conta_anuncios", "conjunto_dados", "empresa", "associacao", "permissoes", "pixel"] as const
export type WebCheckKey = (typeof WEB_CHECK_KEYS)[number]
export const WEB_CHECK_LABELS: Record<WebCheckKey, string> = {
    conta_anuncios: "Acesso à conta de anúncios",
    conjunto_dados: "Acesso ao conjunto de dados",
    empresa: "Empresa dona do conjunto de dados",
    associacao: "Conjunto de dados ligado à conta de anúncios",
    permissoes: "Permissões da credencial",
    pixel: "Pixel do site igual ao conjunto de dados",
}
/** Qualquer uma permite enviar eventos à API de Conversões. */
export const WEB_SEND_PERMISSIONS = ["ads_management", "ads_read"] as const

export const META_WEB_SHARING_NOTICE =
    "São enviados o evento, a data, o canal e, na compra, o valor; e-mail e telefone só embaralhados (SHA-256). Nos formulários do site, também a página, o navegador e os identificadores da Meta. Nenhum nome ou conversa."

export const ACTION_SOURCES = ["website", "phone_call", "physical_store", "email", "system_generated", "other"] as const
export type ActionSource = (typeof ACTION_SOURCES)[number]
/** `null` = canal de outro conector. */
export const ACTION_SOURCE_OF: Record<ConversionChannel, ActionSource | null> = {
    site: "website",
    telefone: "phone_call",
    loja: "physical_store",
    email: "email",
    automatico: "system_generated",
    outro: "other",
    whatsapp: null,
}

/** Canais que uma pessoa pode informar para a Meta Ads. O site nunca é declarado: só vale com o envio recebido. */
export const DECLARABLE_CHANNELS = ["telefone", "loja", "email", "automatico", "outro"] as const satisfies readonly EvidenceChannel[]
