import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { OriginClass } from "@/features/marketing/constants"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"

/**
 * Mensagem (`messages`). `entregue`/`lida`/falha posterior chegam pelo canal WhatsApp (nunca
 * simulados). `canalMessageId` deduplica o inbound e guarda o `providerMessageId` do outbound;
 * `outboundMessageId` é o id do envio no canal.
 */
/** Etapas do encaminhamento da mensagem recebida (ZC-90): ver `IMessage.encaminhamento`. */
export const INBOUND_ROUTING_STAGES = ["descadastro", "atribuir_campanha", "encaminhar", "feito"] as const
export type InboundRoutingStage = (typeof INBOUND_ROUTING_STAGES)[number]

export const MESSAGE_TYPES = [
    "text",
    "template",
    "interactive_buttons",
    "button_reply",
    "media",
    "sticker",
    "location",
    "contacts",
    "interactive_list",
    "interactive_cta_url",
    "location_request",
    "flow_reply",
    "order",
    "unsupported",
] as const
export const MESSAGE_STATUSES = ["recebida", "enviando", "enviada", "entregue", "lida", "falha"] as const

export type MessageType = (typeof MESSAGE_TYPES)[number]
export type MessageStatus = (typeof MESSAGE_STATUSES)[number]

/** Disponibilidade do arquivo no storage do CRM (mídia recebida baixada via `get_inbound_media`). */
export const MEDIA_STATUSES = ["pendente", "disponivel", "expirada", "falha"] as const
export type MediaStatus = (typeof MEDIA_STATUSES)[number]

/**
 * Transcrição automática de áudio recebido. Ausente = áudio antigo (ou recebido sem
 * transcrição configurada): o balão oferece "Transcrever". Só leitura: ninguém edita o texto.
 */
export const TRANSCRIPTION_STATUSES = ["pendente", "processando", "pronta", "falha"] as const
export type TranscriptionStatus = (typeof TRANSCRIPTION_STATUSES)[number]

export interface MessageTranscription {
    status: TranscriptionStatus
    texto?: string | null
    /** Tentativas feitas na última rodada (a automática tenta de novo uma vez). */
    tentativas: number
    /** `automatica`: na chegada do áudio; `manual`: "Transcrever"/"Tentar de novo" no balão. */
    origem: "automatica" | "manual"
    /** Motivo técnico da falha (só servidor; não vai ao balão). */
    erro?: string | null
    /** Início do processamento (trava contra transcrições em paralelo). */
    iniciadaEm?: Date | null
    em?: Date | null
}

export interface MessageMedia {
    mediaType: string
    mimeType?: string
    fileName?: string
    fileSize?: number
    sha256?: string
    referenceUrl?: string
    referenceHandle?: string
    caption?: string
    /** Chave no storage (prefixo da empresa): enviada pelo atendente ou baixada do canal WhatsApp. */
    storageKey?: string
    status?: MediaStatus
    /** Figurinha animada. */
    animated?: boolean
    /** Nota de voz (gravada no compositor). */
    voz?: boolean
    duracaoSegundos?: number
    transcricao?: MessageTranscription
}

export interface MessageLocation {
    latitude: number
    longitude: number
    name?: string
    address?: string
    url?: string
}

export interface MessageSharedContact {
    nome: string
    telefones: Array<{ phone?: string; waId?: string; type?: string }>
    emails?: Array<{ email: string; type?: string }>
    empresa?: string
    cargo?: string
}

export interface MessageListSection {
    title?: string
    rows: Array<{ id: string; title: string; description?: string }>
}

export interface MessageContent {
    texto?: string
    templateName?: string
    /** Template enviado: id no canal e idioma (reenvio monta o mesmo payload). */
    templateId?: string
    language?: string
    /** Valores de `{{n}}` do corpo, na ordem (`parametros[n - 1]`). */
    parametros?: string[]
    parametrosCabecalho?: Record<string, string>
    parametrosBotoes?: Array<{ index: number; subType: "url" | "copy_code"; value: string }>
    /** Botões do template (só exibição). */
    botoesTemplate?: Array<{ type: string; text: string; url?: string; phoneNumber?: string }>
    botoes?: Array<{ id: string; title: string }>
    botaoId?: string
    midia?: MessageMedia
    localizacao?: MessageLocation
    contatos?: MessageSharedContact[]
    /** Cabeçalho/rodapé de mensagens interativas. */
    cabecalho?: string
    rodape?: string
    /** Lista com seções (`interactive_list`). */
    lista?: { buttonText: string; sections: MessageListSection[] }
    /** Botão com link (`interactive_cta_url`). */
    link?: { buttonText: string; url: string }
    /** Mensagem citada (`context.messageId` na entrada, `replyToMessageId` na saída). */
    citacao?: { canalMessageId: string }
    encaminhada?: boolean
    /** Anúncio ou publicação que originou a conversa (ZC-93): só o contexto do atendimento, sem link nem id do clique. */
    origemAnuncio?: { headline?: string; sourceType?: string }
    /** Carrinho recebido do catálogo. */
    pedido?: { catalogId?: string; itens: Array<{ productRetailerId: string; quantity: number; itemPrice: number; currency: string }> }
    /** Resposta de Flow. */
    flow?: { flowName?: string; responseJson: string }
    /** Tipo original não suportado. */
    tipoOriginal?: string
}

export interface MessageReaction {
    autor: "cliente" | "usuario"
    userId: Types.ObjectId | null
    emoji: string
    em: Date
}

/**
 * ZC-69: resultado da checagem de robô do Agente Atendente na mensagem recebida. `avaliando` = a IA ainda está
 * conferindo (o turno não lê a mensagem); `ignorada` = remetente automático (o agente não respondeu); `liberada` = segue o
 * fluxo normal, com o motivo quando a IA não decidiu.
 */
export interface MessageRobotCheck {
    status: "avaliando" | "ignorada" | "liberada"
    motivo: "nao_suportada" | "repetida" | "menu" | "ia" | null
    ia?: { fonte: "jev" | "agente" | "provedor"; modelo: string | null; resposta: "sim" | "nao" | "incerto" | "indisponivel"; valor: number | null; falha: string | null } | null
    em: Date
}

/**
 * ZC-93: oportunidade e origem publicitária da mensagem recebida, só no servidor (nunca no DTO). Grava a oportunidade
 * resolvida e guarda a evidência cifrada até a associação terminar, para a retomada não recriar nem trocar a aquisição.
 */
export interface MessageMarketing {
    estado: "pendente" | "feito"
    /** A oportunidade já foi resolvida (`leadId: null` = nenhuma elegível). */
    resolvida: boolean
    leadId: Types.ObjectId | null
    /** Esta mensagem criou a oportunidade. */
    criado: boolean
    /** Origem recebida; `null` = a coleta não se aplica (sem módulo, sem plano ou outro canal). */
    origem: { classificacao: OriginClass; titulo: string | null; registravel: boolean } | null
    evidencia: EncryptedSecret | null
    /** Referência do site encontrada na mensagem (ZC-97), só pela impressão; `null` = mais de uma, sem como escolher. */
    referencia?: { hash: string | null; telefone?: string | null } | null
    tentativas: number
}

export interface IMessage {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    conversationId: Types.ObjectId
    direcao: "entrada" | "saida"
    /** `agente`: resposta do Agente Vendedor (nome em `agente.nome`). */
    autor: "cliente" | "usuario" | "sistema" | "agente"
    agente?: { nome: string; sessionId: Types.ObjectId } | null
    userId: Types.ObjectId | null
    /** Perfil de quem enviou, gravado no envio. Antigas: ausente. */
    autorPerfil?: string | null
    /** Enviada por quem não era o responsável da conversa naquele momento. */
    porOutro?: boolean
    /** WhatsApp Web (ZC-47): enviada direto pelo celular (ou pelo WhatsApp Web oficial), fora do CRM. */
    enviadaPeloCelular?: boolean
    tipo: MessageType
    conteudo: MessageContent
    status: MessageStatus
    canalMessageId: string | null
    outboundMessageId?: string | null
    idempotencyKey: string | null
    erro: { code: string; message: string; retryable: boolean; metaCode?: number | null } | null
    botaoRespondidoId: string | null
    /** Reações na mensagem (uma por autor: cliente e cada atendente). Reação não vira balão. */
    reacoes?: MessageReaction[]
    roteamento: Record<string, unknown> | null
    /** Número de WhatsApp que enviou a mensagem de saída (rastreio, ZC-37). */
    whatsappNumberId?: Types.ObjectId | null
    campanhaId: Types.ObjectId | null
    /** Transcrição pronta normalizada (`normalizeSearch`) para a busca do Atendimento. */
    transcricaoBusca?: string | null
    /** ZC-69: checagem de robô do Agente Atendente (só mensagens que passaram por ela). */
    agenteRobo?: MessageRobotCheck | null
    /**
     * ZC-90: etapa do encaminhamento da mensagem recebida. Nasce `descadastro` (falta aplicar o descadastro/consentimento),
     * passa a `atribuir_campanha` (falta ligar a resposta à campanha), a `encaminhar` (falta o Agente Atendente ou a regra
     * da carteira) e termina `feito` quando a conversa tem destino. Pendente, a rotina `atendimento-encaminhamento-pendente`
     * (e a reentrega do evento) retoma da etapa em que parou. Ausente = feito (mensagens antigas).
     */
    encaminhamento?: InboundRoutingStage
    /** ZC-90: reserva de quem executa as etapas (um executor por vez; expira para outro retomar se ele cair). */
    encaminhamentoReserva?: { token: string; ate: Date } | null
    marketing?: MessageMarketing | null
    enviadaEm: Date
    recebidaEm: Date | null
}

const messageSchema = new Schema<IMessage>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
        direcao: { type: String, enum: ["entrada", "saida"], required: true },
        autor: { type: String, enum: ["cliente", "usuario", "sistema", "agente"], required: true },
        agente: { type: new Schema({ nome: String, sessionId: { type: Schema.Types.ObjectId, ref: "AgentSession" } }, { _id: false }), default: null },
        userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        autorPerfil: { type: String, default: null },
        porOutro: { type: Boolean, default: false },
        enviadaPeloCelular: { type: Boolean, default: false },
        tipo: { type: String, enum: MESSAGE_TYPES, default: "text" },
        conteudo: { type: Schema.Types.Mixed, default: {} },
        status: { type: String, enum: MESSAGE_STATUSES, required: true },
        canalMessageId: { type: String, default: null },
        outboundMessageId: { type: String, default: null },
        idempotencyKey: { type: String, default: null },
        erro: { type: Schema.Types.Mixed, default: null },
        botaoRespondidoId: { type: String, default: null },
        reacoes: {
            type: [
                new Schema<MessageReaction>(
                    {
                        autor: { type: String, enum: ["cliente", "usuario"], required: true },
                        userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
                        emoji: { type: String, required: true },
                        em: { type: Date, default: Date.now },
                    },
                    { _id: false },
                ),
            ],
            default: [],
        },
        roteamento: { type: Schema.Types.Mixed, default: null },
        whatsappNumberId: { type: Schema.Types.ObjectId, ref: "WhatsAppNumber", default: null },
        campanhaId: { type: Schema.Types.ObjectId, ref: "Campaign", default: null },
        transcricaoBusca: { type: String },
        agenteRobo: { type: Schema.Types.Mixed, default: undefined },
        encaminhamento: { type: String, enum: [...INBOUND_ROUTING_STAGES], default: undefined },
        encaminhamentoReserva: { type: new Schema({ token: { type: String, required: true }, ate: { type: Date, required: true } }, { _id: false }), default: undefined },
        marketing: { type: Schema.Types.Mixed, default: undefined },
        enviadaEm: { type: Date, default: Date.now },
        recebidaEm: { type: Date, default: null },
    },
    { collection: "messages" },
)

messageSchema.index({ companyId: 1, conversationId: 1, enviadaEm: -1 })
messageSchema.index({ companyId: 1, transcricaoBusca: 1 }, { partialFilterExpression: { transcricaoBusca: { $type: "string" } } })
messageSchema.index({ companyId: 1, canalMessageId: 1 }, { unique: true, partialFilterExpression: { canalMessageId: { $type: "string" } } })
// Rotina do encaminhamento pendente (ZC-90): só as mensagens com encaminhamento por terminar.
messageSchema.index({ companyId: 1, encaminhamento: 1, recebidaEm: 1 }, { partialFilterExpression: { encaminhamento: { $in: ["descadastro", "atribuir_campanha", "encaminhar"] } } })
// Associação publicitária por terminar (ZC-93) e as mensagens ligadas a uma oportunidade com pendência (mescla).
messageSchema.index({ companyId: 1, "marketing.estado": 1, recebidaEm: 1 }, { partialFilterExpression: { "marketing.estado": "pendente" } })

export const Message: Model<IMessage> = (mongoose.models.Message as Model<IMessage>) || mongoose.model<IMessage>("Message", messageSchema)
