import type { ConversationEventType } from "@/lib/db/models/ConversationEvent"
import type { MessageContent, MessageStatus, MessageType } from "@/lib/db/models/Message"
import type { QueueFlag } from "./utils/queues"
import type { BolsaoMotivo } from "./utils/bolsao"
import type { WhatsAppNumberStatus } from "@/features/whatsapp/numbers/constants"
import type { WhatsAppChannel } from "@/features/whatsapp/numbers/channel"

/** DTOs do atendimento (tipos apenas — sem Mongoose em runtime no cliente). */

/**
 * Selo do número de WhatsApp da conversa (ZC-37): as respostas saem por ele. ZC-47: número da Meta (`canal: meta`) ou
 * instância de WhatsApp Web (`canal: web`, com a conexão do celular; sem janela de 24 h nem templates).
 */
export interface ConversationNumberDto {
    id: string
    titulo: string
    /** Meta: nome verificado; WhatsApp Web: nome do perfil conectado. */
    nomeVerificado: string | null
    exibicao: string | null
    situacao: WhatsAppNumberStatus | null
    ativo: boolean
    removido: boolean
    /** `null` só quando o número foi removido e a origem não é mais conhecida. */
    canal: WhatsAppChannel | null
    /** Só WhatsApp Web: o celular está conectado agora. */
    conectada: boolean | null
}

export interface ConversationListItemDto {
    id: string
    contactId: string
    clientId: string | null
    nome: string
    razaoSocial: string | null
    celular: string | null
    previa: string
    /** Tipo da última mensagem (ícone da prévia, como no WhatsApp): tipo, `media:<arquivo>` ou `reaction`. */
    previaTipo: string | null
    ultimaMensagemEm: string | null
    naoLidas: number
    /** As não lidas são do responsável, e não de quem olha: contador em cinza, sem destaque. */
    naoLidasDoResponsavel: boolean
    responsavelId: string | null
    responsavelNome: string | null
    optOut: boolean
    naoIdentificado: boolean
    janelaExpiraEm: string | null
    filas: QueueFlag[]
    /** Conversa no Bolsão (sem responsável, enviada pela regra da carteira) e o motivo. */
    bolsao: boolean
    bolsaoMotivo: BolsaoMotivo | null
    /** Agente Vendedor: `atendendo` (selo "Agente atendendo") ou `passada` ("Passada pelo agente"). */
    agente?: "atendendo" | "passada" | null
    /** Número de WhatsApp da conversa; `null` = conversa antiga sem número. */
    numero: ConversationNumberDto | null
}

export interface BolsaoCountDto {
    total: number
    /** Cidades dos clientes com conversa no Bolsão (escopo + filiais, sem o filtro de cidade): opções do filtro. */
    cidades: string[]
}

export interface ConversationListResponse {
    items: ConversationListItemDto[]
    nextCursor: string | null
}

/** Campanha de onde a conversa veio, com as regras para consultar no atendimento. */
export interface ConversationCampaignDto {
    id: string
    codigo: string
    nome: string
    regras: string
    periodo: { inicio: string | null; fim: string | null }
}

export interface ConversationDetailDto extends ConversationListItemDto {
    filialId: string | null
    leadId: string | null
    assumidaEm: string | null
}

/** Template aprovado que o atendimento pode enviar (número de envio da empresa). */
export interface SendableTemplateDto {
    templateId: string
    name: string
    language: string
    category: "MARKETING" | "UTILITY" | "AUTHENTICATION"
    header: { format: "TEXT"; text: string; example: string | null } | { format: "IMAGE" | "VIDEO" | "DOCUMENT"; exampleUrl: string | null } | null
    body: string
    /** Exemplo de cada `{{n}}` do corpo (`bodyExamples[n - 1]`). */
    bodyExamples: string[]
    footer: string | null
    buttons: Array<{ type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER" | "COPY_CODE"; text: string; url?: string; phoneNumber?: string; example?: string }>
    /** `false` = formato que o CRM ainda não envia (variáveis nomeadas, autenticação). */
    suportado: boolean
    motivo: string | null
}

export interface SendableTemplateListDto {
    registrationId: string
    templates: SendableTemplateDto[]
}

export interface MessageDto {
    kind: "message"
    id: string
    direcao: "entrada" | "saida"
    autor: "cliente" | "usuario" | "sistema" | "agente"
    autorNome: string | null
    /** Perfil de quem enviou, quando o balão deve mostrá-lo ("Nome · Perfil"). */
    autorPerfil?: string | null
    /** WhatsApp Web (ZC-47): enviada direto pelo celular, fora do CRM (marca "Enviada pelo celular"). */
    enviadaPeloCelular?: boolean
    tipo: MessageType
    conteudo: MessageContent
    status: MessageStatus
    erro: { code: string; message: string; retryable: boolean } | null
    botaoRespondidoId: string | null
    /** `wamid` no canal: só mensagens com ele podem ser citadas ou receber reação. */
    canalMessageId: string | null
    reacoes: ReactionDto[]
    /** Mensagem citada (quando `conteudo.citacao` existe e a original está nesta conversa). */
    citada: QuotedMessageDto | null
    em: string
    /** Só no cliente (balão otimista de anexo): miniatura local e progresso do upload (0–100). */
    local?: { previewUrl?: string; progress?: number | null }
}

export interface ReactionDto {
    autor: "cliente" | "usuario"
    userId: string | null
    autorNome: string | null
    emoji: string
}

/** Mensagem citada, resolvida no servidor para o balão (autor + prévia). */
export interface QuotedMessageDto {
    id: string
    direcao: "entrada" | "saida"
    autorNome: string | null
    tipo: MessageType
    /** Tipo do arquivo citado (ícone da prévia). */
    mediaType: string | null
    previa: string
}

export interface ConversationEventDto {
    kind: "event"
    id: string
    tipo: ConversationEventType
    dados: Record<string, unknown>
    userNome: string | null
    em: string
}

export type TimelineItemDto = MessageDto | ConversationEventDto

/** Atribuir/transferir. */
export type AssignAction = "atribuida" | "transferida"

export interface AssignableSellerDto {
    id: string
    nome: string
}

export interface AssignResultDto {
    resultado: AssignAction | "inalterada"
    responsavelId: string
    responsavelNome: string | null
}

export const ASSIGN_SKIP_REASONS = ["ja_responsavel", "nao_elegivel", "ja_mudou", "fora_do_escopo", "erro"] as const
export type AssignSkipReason = (typeof ASSIGN_SKIP_REASONS)[number]

export interface BulkAssignResultDto {
    aplicadas: Array<{ id: string; acao: AssignAction }>
    ignoradas: Array<{ id: string; motivo: AssignSkipReason }>
}

export const CONVERSATION_ASSIGNED_EVENT = "conversation-assigned"

/** Reset do atendimento do contato (ZC-42) no canal da conversa: a linha do tempo aberta descarta o cache e recarrega. */
export const CONVERSATION_RESET_EVENT = "conversation-reset"

/** `conversation-assigned` nos canais `private-user-{id}` de quem recebe e de quem perde. */
export interface ConversationAssignedPayload {
    companyId: string
    conversationId: string
    acao: AssignAction
    deUserId: string | null
    deNome: string | null
    paraUserId: string
    paraNome: string | null
    porUserId: string
    porNome: string | null
    contatoNome: string
}

export interface TimelineResponse {
    items: TimelineItemDto[]
    hasMore: boolean
}

/** Contato do cliente na etapa "Contato" da nova conversa, com a regra já aplicada. */
export interface StartContactDto {
    id: string
    nome: string
    cargo: string
    celular: string | null
    whatsappValido: boolean
    telefone: string | null
    optOut: boolean
    conversa: {
        /** `null` = existe, mas fora do escopo de quem vê (sem revelar quem atende). */
        id: string | null
        responsavel: "eu" | "outro" | null
        responsavelNome: string | null
        bolsao: boolean
        janelaExpiraEm: string | null
    } | null
    habilitado: boolean
    /** `iniciar` (ZC-47): WhatsApp Web sem conversa — abre direto, sem template. */
    acao: "abrir_conversa" | "template" | "iniciar" | "bloqueado"
    motivo: string | null
}

export interface StartContactListDto {
    clientId: string
    clientOptOut: boolean
    /** Dados do cliente para as origens do template (Cliente e Responsável). */
    cliente: { razaoSocial: string; nomeFantasia: string | null; cidade: string; uf: string; vendedor: string | null; filial: string | null }
    contatos: StartContactDto[]
}
