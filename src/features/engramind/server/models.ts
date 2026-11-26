import { Schema, model, models, type Model } from "mongoose"

/**
 * Coleções do Engramind no CRM (ZC-2). Nenhuma é fonte das memórias (a fonte é o Engramind):
 * - `engramind_state` (singleton `global`): última configuração automática (passos, sem segredos), id do
 *   token do agente em uso, marcador do webhook e a saúde do contexto (último OK, indisponível desde).
 * - `engramind_context_cache`: último bloco do contexto por canais (`_id` = sha256), usado quando o
 *   Engramind cai. `companyId` = empresa dos canais (`null` no bloco só do global).
 * - `engramind_webhook_events`: ids dos eventos recebidos (TTL 24 h), para descartar repetidos.
 * - `engramind_pending_writes`: fila das gravações das ferramentas do agente que o Engramind não aceitou
 *   (ver `pending-writes.ts`).
 */

export type BootstrapStepStatus = "ok" | "skipped" | "warn" | "error" | "pending"

export interface BootstrapStepRecord {
    id: string
    label: string
    status: BootstrapStepStatus
    message: string
    at: Date
}

export interface IEngramindState {
    _id: string
    bootstrap: { ranAt: Date; ok: boolean; steps: BootstrapStepRecord[] } | null
    /** Id (não o segredo) do token do agente em uso. */
    agentTokenId: string | null
    /** Id (não o segredo) do token do Agente Assistente em uso (ZC-20). */
    assistantAgentTokenId?: string | null
    /** Id (não o segredo) do token do Agente Garimpeiro em uso (ZC-50). */
    garimpeiroAgentTokenId?: string | null
    /** Registro do webhook começado e não concluído (segredo local e remoto podem divergir). */
    webhookPending: boolean
    /**
     * Trava da configuração automática entre instâncias (Vercel/Docker com várias réplicas): dono e
     * validade, renovada a cada passo. Vencida, outra execução pode assumir.
     */
    bootstrapLease: { owner: string; until: Date } | null
    memoryContext: { lastOkAt: Date | null; unavailableSince: Date | null; lastError: string | null } | null
    pendingWrites: { lastRunAt: Date | null; lastResult: { delivered: number; failed: number; remaining: number } | null } | null
}

export interface IEngramindContextCache {
    _id: string
    companyId: string | null
    channels: string[]
    content: string
    version: string
    dirty: boolean
    fetchedAt: Date
}

export interface IEngramindWebhookEvent {
    _id: string
    type: string
    receivedAt: Date
}

const stateSchema = new Schema<IEngramindState>(
    {
        _id: { type: String, required: true },
        bootstrap: { type: Schema.Types.Mixed, default: null },
        agentTokenId: { type: String, default: null },
        assistantAgentTokenId: { type: String, default: null },
        garimpeiroAgentTokenId: { type: String, default: null },
        webhookPending: { type: Boolean, default: false },
        bootstrapLease: { type: Schema.Types.Mixed, default: null },
        memoryContext: { type: Schema.Types.Mixed, default: null },
        pendingWrites: { type: Schema.Types.Mixed, default: null },
    },
    { collection: "engramind_state", versionKey: false, minimize: false },
)

const contextSchema = new Schema<IEngramindContextCache>(
    {
        _id: { type: String, required: true },
        companyId: { type: String, default: null, index: true },
        channels: [String],
        content: String,
        version: String,
        dirty: { type: Boolean, default: false },
        fetchedAt: Date,
    },
    { collection: "engramind_context_cache", versionKey: false },
)
contextSchema.index({ channels: 1 })

const webhookSchema = new Schema<IEngramindWebhookEvent>(
    { _id: { type: String, required: true }, type: String, receivedAt: { type: Date, default: Date.now, expires: 24 * 60 * 60 } },
    { collection: "engramind_webhook_events", versionKey: false },
)

export const ENGRAMIND_STATE_ID = "global"

export const EngramindState: Model<IEngramindState> = (models.EngramindState as Model<IEngramindState>) ?? model<IEngramindState>("EngramindState", stateSchema)
export const EngramindContextCache: Model<IEngramindContextCache> =
    (models.EngramindContextCache as Model<IEngramindContextCache>) ?? model<IEngramindContextCache>("EngramindContextCache", contextSchema)
export const EngramindWebhookEvent: Model<IEngramindWebhookEvent> =
    (models.EngramindWebhookEvent as Model<IEngramindWebhookEvent>) ?? model<IEngramindWebhookEvent>("EngramindWebhookEvent", webhookSchema)

// ── Fila de pendências ──────────────────────────────────────────────────────

export type PendingOp = "upsert" | "update" | "archive"

export interface IPendingWrite {
    _id: string
    companyId: string
    contactId: string | null
    channel: string
    op: PendingOp
    /** `upsert`: a `key`; `update`/`archive`: o id da memória. */
    target: string
    /** `upsert`: corpo de `create_memory` (com `key` e `upsert`); `update`: `{ text, origin }`. */
    body: Record<string, unknown>
    attempts: number
    lastError: string | null
    /** Recusa definitiva (validação): fica visível na tela da integração até ser descartada. */
    failed: boolean
    createdAt: Date
    updatedAt: Date
}

const schema = new Schema<IPendingWrite>(
    {
        _id: { type: String, required: true },
        companyId: { type: String, required: true, index: true },
        contactId: { type: String, default: null },
        channel: { type: String, required: true },
        op: { type: String, enum: ["upsert", "update", "archive"], required: true },
        target: { type: String, required: true },
        body: { type: Schema.Types.Mixed, default: () => ({}) },
        attempts: { type: Number, default: 0 },
        lastError: { type: String, default: null },
        failed: { type: Boolean, default: false },
    },
    { collection: "engramind_pending_writes", timestamps: true, versionKey: false, minimize: false },
)
schema.index({ failed: 1, createdAt: 1 })

export const PendingWrite: Model<IPendingWrite> = (models.EngramindPendingWrite as Model<IPendingWrite>) ?? model<IPendingWrite>("EngramindPendingWrite", schema)

// ── Similares das memórias (ZC-36) ──────────────────────────────────────────

/**
 * `engramind_related_memories`: as similares de cada memória dos canais do CRM (`_id` = id da memória), lidas do
 * `similar` de `GET /v1/memories/{id}` (nunca de `/v1/hints`), para as arestas e o agrupamento dos universos.
 * Guarda só ids, canal e notas (nunca o texto). `companyId` = empresa do canal (`null` no global e nas pessoas).
 */
export interface IEngramindRelatedMemory {
    _id: string
    channel: string
    companyId: string | null
    related: { id: string; score: number }[]
    memoryVersion: number | null
    computedAt: Date | null
    failedAt: Date | null
}

const relatedSchema = new Schema<IEngramindRelatedMemory>(
    {
        _id: { type: String, required: true },
        channel: { type: String, required: true, index: true },
        companyId: { type: String, default: null, index: true },
        related: { type: [{ _id: false, id: String, score: Number }], default: [] },
        memoryVersion: { type: Number, default: null },
        computedAt: { type: Date, default: null },
        failedAt: { type: Date, default: null },
    },
    { collection: "engramind_related_memories", versionKey: false },
)
relatedSchema.index({ "related.id": 1 })

export const EngramindRelatedMemory: Model<IEngramindRelatedMemory> =
    (models.EngramindRelatedMemory as Model<IEngramindRelatedMemory>) ?? model<IEngramindRelatedMemory>("EngramindRelatedMemory", relatedSchema)
