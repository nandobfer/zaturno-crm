import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Coleções do Agente Assistente (ZC-20). Dado PESSOAL e global: a conversa é da pessoa (que troca de empresa pela
 * URL), não de uma empresa. `companyId` guarda só a empresa aberta quando a conversa começou (informação), e toda
 * leitura filtra por `userId`.
 *
 * - `assistant_sessions`: uma conversa (título e resumo automáticos, estado do turno);
 * - `assistant_messages`: mensagens; `parts` (passos e texto, com os detalhes técnicos que a tela NÃO recebe) e
 *   `modelMessages` (JSON das mensagens da AI SDK do turno, em texto porque resultados de ferramenta podem ter
 *   chaves que o Mongo recusa);
 * - `assistant_pending_actions`: ações à espera de Confirmar/Cancelar (entrada cifrada, expira em 24 h);
 * - `assistant_mcp_servers`: servidores MCP externos (HTTP/SSE) cadastrados pelo administrador;
 * - `assistant_skills`: skills (SKILL.md) do assistente.
 */

export type AssistantSessionStatus = "idle" | "running" | "awaiting_confirmation" | "error"

export interface IAssistantSession {
    _id: Types.ObjectId
    userId: Types.ObjectId
    companyId: Types.ObjectId | null
    title: string
    summary: string
    titleSource: "auto" | "manual"
    status: AssistantSessionStatus
    lastError: string | null
    turnStartedAt: Date | null
    /** Batimento do turno em andamento (a cada 5 s): sem batimento recente, o turno não tem processo vivo. */
    turnHeartbeatAt?: Date | null
    /** "Parar" pedido para o turno em andamento (lido pelo batimento, em qualquer instância). */
    stopRequestedAt?: Date | null
    archived: boolean
    messageCount: number
    nextSeq: number
    lastMessageAt: Date
    /** `guia`: sessão de um guia de primeiros passos (ZC-24); registro antigo sem o campo é conversa. */
    tipo?: "conversa" | "guia"
    guiaId?: Types.ObjectId | null
    /**
     * Corte em blocos do histórico (ZC-91): fica fixo até o próximo corte, então o histórico enviado só cresce no fim.
     * Só servidor: nunca entra em DTO, stream ou evento.
     */
    historyCut?: IAssistantHistoryCut | null
    /** Estado das instruções do turno anterior (ZC-91): hashes por componente e o bloco de memórias congelado. Só servidor. */
    promptState?: IAssistantPromptState | null
    createdAt: Date
    updatedAt: Date
}

export interface IAssistantHistoryCut {
    /** Primeira mensagem (`seq`) enviada ao modelo; as anteriores viram o resumo. */
    fromSeq: number
    /** Mensagens com `seq` menor têm os resultados de ferramentas trocados por um aviso curto. */
    compactBeforeSeq: number
    /** Cópia do resumo da conversa no momento do corte (não muda até o próximo corte). */
    summary: string
    omitted: number
    at: Date
}

export interface IAssistantPromptState {
    /** Hash (sha-256) de cada componente das instruções e da lista de ferramentas: nunca o texto. */
    hashes: Record<string, string>
    /** Bloco de memórias congelado na conversa (relido no 1º turno, no corte e na troca de empresa). */
    memoryBlock: string
    memoryCompanyId: string | null
    /**
     * O bloco veio de uma leitura boa (ao vivo ou do cache do Engramind). `false`: a leitura falhou sem cache, o bloco é
     * o anterior da mesma empresa (ou vazio) e o próximo turno tenta de novo. Registro sem o campo conta como `true`.
     */
    memoryOk?: boolean
}

const sessionSchema = new Schema<IAssistantSession>(
    {
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
        title: { type: String, default: "" },
        summary: { type: String, default: "" },
        titleSource: { type: String, enum: ["auto", "manual"], default: "auto" },
        status: { type: String, enum: ["idle", "running", "awaiting_confirmation", "error"], default: "idle" },
        lastError: { type: String, default: null },
        turnStartedAt: { type: Date, default: null },
        turnHeartbeatAt: { type: Date, default: null },
        stopRequestedAt: { type: Date, default: null },
        archived: { type: Boolean, default: false },
        messageCount: { type: Number, default: 0 },
        nextSeq: { type: Number, default: 0 },
        lastMessageAt: { type: Date, default: () => new Date() },
        tipo: { type: String, enum: ["conversa", "guia"], default: "conversa" },
        guiaId: { type: Schema.Types.ObjectId, ref: "Guide", default: null },
        historyCut: { type: Schema.Types.Mixed, default: null },
        promptState: { type: Schema.Types.Mixed, default: null },
    },
    { collection: "assistant_sessions", timestamps: true },
)
sessionSchema.index({ userId: 1, archived: 1, lastMessageAt: -1 })
// Uma sessão de guia por pessoa e por guia (ZC-24).
sessionSchema.index({ userId: 1, guiaId: 1 }, { unique: true, partialFilterExpression: { tipo: "guia" } })

export interface IAssistantToolPart {
    type: "tool"
    id: string
    name: string
    group: string
    label: string
    state: "running" | "done" | "error"
    input: string | null
    output: string | null
    /** Detalhe técnico (só servidor). */
    error: string | null
    /** Código do erro (FORBIDDEN, NOT_FOUND…), para a mensagem humana. */
    errorCode: string | null
    confirmation: { actionId: string; summary: string; status: "pending" | "confirmed" | "cancelled" | "failed" | "expired" } | null
    durationMs: number | null
    /** Arquivo gerado pela ferramenta (relatório em PDF, ZC-30): o cartão do chat baixa pela rota autenticada. */
    arquivo?: IAssistantFileRef | null
}

/** Arquivo entregue na conversa: o suficiente para o cartão, sem chave do storage nem URL assinada. */
export interface IAssistantFileRef {
    id: string
    nome: string
    tamanho: number
    paginas: number | null
    empresa: string | null
}

export type IAssistantPart = { type: "text"; text: string } | IAssistantToolPart

export interface IAssistantMessage {
    _id: Types.ObjectId
    sessionId: Types.ObjectId
    userId: Types.ObjectId
    seq: number
    role: "user" | "assistant"
    kind: "message" | "confirmation"
    text: string
    /** Id gerado no navegador para a mensagem da pessoa: casa o balão otimista com a gravada (sem duplicar). */
    clientMessageId?: string | null
    parts: IAssistantPart[]
    modelMessages: string
    status: "complete" | "interrupted" | "error"
    /** Código da falha (`provider`, `timeout`…) — a tela mostra a mensagem humana; o detalhe vai só para o log. */
    errorCode: string | null
    usage: { inputTokens: number | null; outputTokens: number | null; totalTokens: number | null } | null
    durationMs: number | null
    model: string | null
    /** Contagens do turno sobre a entrega das ferramentas (ZC-88/ZC-91): só números e códigos, nunca nomes; fora do DTO. */
    toolStats?: IAssistantToolStats | null
    createdAt: Date
}

/** Uma etapa do turno (uma chamada ao provedor), em ms e tokens. `null` quando o provedor não informa. */
export interface IAssistantStepStats {
    /** Do início da etapa ao primeiro trecho do provedor (raciocínio, texto ou ferramenta). */
    primeiroTrechoMs: number | null
    /** Do início da etapa ao primeiro texto visível. */
    primeiroTextoMs: number | null
    duracaoMs: number | null
    entrada: number | null
    cacheLido: number | null
    raciocinio: number | null
    saida: number | null
}

export interface IAssistantToolStats {
    modo: "dynamic" | "full"
    etapas: number
    ferramentasPorEtapa: number[]
    tokensEntradaPorEtapa: number[]
    buscas: number
    chamadasMcpExterno: number
    /** ZC-91: detalhe por etapa e dados do turno. */
    etapasDetalhe?: IAssistantStepStats[]
    /** Preparo do app antes da 1ª chamada ao provedor. */
    preparoMs?: number | null
    corteHistorico?: boolean
    instrucoesMudaram?: boolean
    ferramentasMudaram?: boolean
    /** Componentes que mudaram em relação ao turno anterior (`empresa`, `memorias`, `base`, `skills`, `catalogo`, `ferramentas`). */
    motivosMudanca?: string[]
    execucoes?: number
    execucoesInvalidas?: number
    /** ZC-88 (registros antigos). */
    carregadasNoInicio?: number
    carregadasNoTurno?: number
    cargas?: number
    descartadasNaRevalidacao?: number
}

const messageSchema = new Schema<IAssistantMessage>(
    {
        sessionId: { type: Schema.Types.ObjectId, ref: "AssistantSession", required: true },
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        seq: { type: Number, required: true },
        role: { type: String, enum: ["user", "assistant"], required: true },
        kind: { type: String, enum: ["message", "confirmation"], default: "message" },
        text: { type: String, default: "" },
        clientMessageId: { type: String, default: null },
        parts: { type: Schema.Types.Mixed, default: [] },
        modelMessages: { type: String, default: "[]" },
        status: { type: String, enum: ["complete", "interrupted", "error"], default: "complete" },
        errorCode: { type: String, default: null },
        usage: { type: Schema.Types.Mixed, default: null },
        durationMs: { type: Number, default: null },
        model: { type: String, default: null },
        toolStats: { type: Schema.Types.Mixed, default: null },
    },
    { collection: "assistant_messages", timestamps: { createdAt: true, updatedAt: false } },
)
messageSchema.index({ sessionId: 1, seq: 1 }, { unique: true })

export interface IAssistantPendingAction {
    _id: Types.ObjectId
    sessionId: Types.ObjectId
    userId: Types.ObjectId
    messageId: string
    toolCallId: string
    toolName: string
    summary: string
    /** Entrada da ferramenta, cifrada (`secretBox`). */
    input: string
    /** Slug da empresa padrão do turno (resolvido de novo na execução). */
    companySlug: string | null
    status: "pending" | "running" | "confirmed" | "cancelled" | "failed" | "expired"
    expiresAt: Date
    decidedAt: Date | null
    createdAt: Date
}

const pendingSchema = new Schema<IAssistantPendingAction>(
    {
        sessionId: { type: Schema.Types.ObjectId, ref: "AssistantSession", required: true },
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        messageId: { type: String, required: true },
        toolCallId: { type: String, required: true },
        toolName: { type: String, required: true },
        summary: { type: String, default: "" },
        input: { type: String, required: true },
        companySlug: { type: String, default: null },
        status: { type: String, enum: ["pending", "running", "confirmed", "cancelled", "failed", "expired"], default: "pending" },
        expiresAt: { type: Date, required: true },
        decidedAt: { type: Date, default: null },
    },
    { collection: "assistant_pending_actions", timestamps: { createdAt: true, updatedAt: false } },
)
pendingSchema.index({ userId: 1, sessionId: 1, status: 1 })
// Remove do banco um dia depois de vencer (a vencida já não pode ser confirmada).
pendingSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 })

export interface IAssistantMcpTool {
    name: string
    title: string
    description: string
    inputSchema: Record<string, unknown>
    annotations: { readOnlyHint?: boolean; destructiveHint?: boolean } | null
}

export interface IAssistantMcpServer {
    _id: Types.ObjectId
    name: string
    slug: string
    description: string
    enabled: boolean
    transport: "http" | "sse"
    url: string
    /** Cabeçalhos com o valor cifrado (`secretBox`); o valor nunca volta em resposta, log ou auditoria. */
    headers: { key: string; value: string }[]
    /** Ajuste de confirmação por ferramenta (nome original no servidor). */
    confirmations: Record<string, boolean>
    /** Perfis (cargos) que podem usar este servidor; vazio = ninguém. */
    roleIds: string[]
    tools: IAssistantMcpTool[]
    toolsSyncedAt: Date | null
    lastError: string | null
    lastCheckedAt: Date | null
    createdAt: Date
    updatedAt: Date
}

const mcpServerSchema = new Schema<IAssistantMcpServer>(
    {
        name: { type: String, required: true, trim: true, maxlength: 60 },
        slug: { type: String, required: true },
        description: { type: String, default: "", maxlength: 300 },
        enabled: { type: Boolean, default: false },
        transport: { type: String, enum: ["http", "sse"], default: "http" },
        url: { type: String, required: true },
        headers: { type: [{ key: String, value: String, _id: false }], default: [] },
        confirmations: { type: Schema.Types.Mixed, default: {} },
        roleIds: { type: [String], default: [] },
        tools: { type: Schema.Types.Mixed, default: [] },
        toolsSyncedAt: { type: Date, default: null },
        lastError: { type: String, default: null },
        lastCheckedAt: { type: Date, default: null },
    },
    { collection: "assistant_mcp_servers", timestamps: true },
)
mcpServerSchema.index({ slug: 1 }, { unique: true })

export interface IAssistantSkillFile {
    path: string
    content: string
    size: number
}

export interface IAssistantSkill {
    _id: Types.ObjectId
    name: string
    description: string
    body: string
    files: IAssistantSkillFile[]
    origin: { kind: "manual" | "github"; repo: string | null; ref: string | null; path: string | null }
    hash: string
    enabled: boolean
    size: number
    createdAt: Date
    updatedAt: Date
}

const skillSchema = new Schema<IAssistantSkill>(
    {
        name: { type: String, required: true },
        description: { type: String, default: "" },
        body: { type: String, default: "" },
        files: { type: [{ path: String, content: String, size: Number, _id: false }], default: [] },
        origin: { type: Schema.Types.Mixed, default: { kind: "manual", repo: null, ref: null, path: null } },
        hash: { type: String, default: "" },
        enabled: { type: Boolean, default: false },
        size: { type: Number, default: 0 },
    },
    { collection: "assistant_skills", timestamps: true },
)
skillSchema.index({ name: 1 }, { unique: true })

export const AssistantSession: Model<IAssistantSession> = (mongoose.models.AssistantSession as Model<IAssistantSession>) || mongoose.model<IAssistantSession>("AssistantSession", sessionSchema)
export const AssistantMessage: Model<IAssistantMessage> = (mongoose.models.AssistantMessage as Model<IAssistantMessage>) || mongoose.model<IAssistantMessage>("AssistantMessage", messageSchema)
export const AssistantPendingAction: Model<IAssistantPendingAction> =
    (mongoose.models.AssistantPendingAction as Model<IAssistantPendingAction>) || mongoose.model<IAssistantPendingAction>("AssistantPendingAction", pendingSchema)
export const AssistantMcpServer: Model<IAssistantMcpServer> = (mongoose.models.AssistantMcpServer as Model<IAssistantMcpServer>) || mongoose.model<IAssistantMcpServer>("AssistantMcpServer", mcpServerSchema)
export const AssistantSkill: Model<IAssistantSkill> = (mongoose.models.AssistantSkill as Model<IAssistantSkill>) || mongoose.model<IAssistantSkill>("AssistantSkill", skillSchema)
