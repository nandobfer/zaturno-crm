import { createStore, del, entries, set, type UseStore } from "idb-keyval"

/**
 * Fila de envio das visitas no aparelho (issue #51, sem internet). Check-in e check-out (com as fotos em Blob e
 * o horário real) ficam guardados no IndexedDB e são enviados em ordem quando a conexão volta. O id da visita é
 * gerado no aparelho, então reenviar nunca duplica. Só erro de regra de negócio (400, 404, 409, 422) tira o item
 * da fila e é avisado; falha de rede, 5xx, sessão expirada (401) e os demais mantêm o item para a próxima
 * tentativa. Sem IndexedDB (testes, navegador antigo), a fila fica
 * só em memória.
 */

export type OutboxKind = "checkin" | "checkout"

export interface OutboxPhoto {
    /** `fotos` ou `respostas.{campoId}` (campo "Fotos" do formulário). */
    field: string
    blob: Blob
    mimeType: string
}

export interface OutboxItem {
    key: string
    slug: string
    kind: OutboxKind
    visitId: string
    clientId: string
    clientNome: string
    body: Record<string, unknown>
    photos: OutboxPhoto[]
    createdAt: number
}

export interface OutboxSender {
    uploadPhoto(slug: string, visitId: string, photo: OutboxPhoto): Promise<string>
    send(item: OutboxItem, body: Record<string, unknown>): Promise<unknown>
}

export type SendOutcome = { status: "sent"; result: unknown } | { status: "pending" } | { status: "rejected"; error: unknown }

let store: UseStore | null | undefined
const memory = new Map<string, OutboxItem>()
let snapshot: OutboxItem[] = []
let loaded: Promise<void> | null = null
const listeners = new Set<() => void>()

function idbStore(): UseStore | null {
    if (store !== undefined) return store
    try {
        store = typeof indexedDB === "undefined" ? null : createStore("crm-visitas", "fila")
    } catch {
        store = null
    }
    return store
}

function publish() {
    snapshot = [...memory.values()].sort((a, b) => a.createdAt - b.createdAt)
    for (const listener of listeners) listener()
}

/** Carrega o que ficou guardado de outra sessão (uma vez). */
export function loadOutbox(): Promise<void> {
    if (!loaded) {
        loaded = (async () => {
            const target = idbStore()
            if (!target) return
            try {
                for (const [key, value] of await entries<string, OutboxItem>(target)) memory.set(key, value)
            } catch {
                // IndexedDB indisponível (modo privado etc.): segue só em memória.
            }
            publish()
        })()
    }
    return loaded
}

export function subscribeOutbox(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

export const outboxSnapshot = (): OutboxItem[] => snapshot
const EMPTY: OutboxItem[] = []
export const emptyOutbox = (): OutboxItem[] => EMPTY

async function persist(item: OutboxItem) {
    memory.set(item.key, item)
    publish()
    const target = idbStore()
    if (target) await set(item.key, item, target).catch(() => undefined)
}

async function remove(key: string) {
    memory.delete(key)
    publish()
    const target = idbStore()
    if (target) await del(key, target).catch(() => undefined)
}

export async function enqueue(item: Omit<OutboxItem, "key" | "createdAt">, now: number = Date.now()): Promise<OutboxItem> {
    await loadOutbox()
    const full: OutboxItem = { ...item, key: `${item.kind}:${item.visitId}`, createdAt: now }
    await persist(full)
    return full
}

/** Recusas de regra de negócio: o registro nunca vai passar como está. */
const BUSINESS_REJECTIONS = new Set([400, 404, 409, 422])

/**
 * Tenta de novo depois tudo que não é recusa de regra de negócio: sem resposta (rede), 5xx, 408, 429 e
 * sessão expirada (401) ou recusada enquanto o login renova (403).
 */
export function isRetryable(error: unknown): boolean {
    const status = (error as { response?: { status?: number } } | null)?.response?.status
    return status === undefined || !BUSINESS_REJECTIONS.has(status)
}

function withPhotoKeys(body: Record<string, unknown>, photos: Array<{ field: string; key: string }>): Record<string, unknown> {
    const next: Record<string, unknown> = { ...body, respostas: { ...((body.respostas as Record<string, unknown> | undefined) ?? {}) } }
    for (const { field, key } of photos) {
        if (field === "fotos") next.fotos = [...((next.fotos as string[] | undefined) ?? []), key]
        else if (field.startsWith("respostas.")) {
            const id = field.slice("respostas.".length)
            const answers = next.respostas as Record<string, unknown>
            answers[id] = [...((answers[id] as string[] | undefined) ?? []), key]
        }
    }
    if (!body.respostas) delete next.respostas
    return next
}

async function sendOne(item: OutboxItem, sender: OutboxSender): Promise<SendOutcome> {
    try {
        const uploaded: Array<{ field: string; key: string }> = []
        for (const photo of item.photos) uploaded.push({ field: photo.field, key: await sender.uploadPhoto(item.slug, item.visitId, photo) })
        const result = await sender.send(item, withPhotoKeys(item.body, uploaded))
        await remove(item.key)
        return { status: "sent", result }
    } catch (error) {
        if (isRetryable(error)) return { status: "pending" }
        await remove(item.key)
        return { status: "rejected", error }
    }
}

/**
 * O registro não saiu na hora: passa a contar como feito sem internet (o servidor aceita horário mais antigo e
 * check-in fora do raio com a justificativa pendente, em vez de recusar e a fila apagar).
 */
export async function markOffline(key: string): Promise<void> {
    const item = memory.get(key)
    if (!item || item.body.offline === true) return
    await persist({ ...item, body: { ...item.body, offline: true } })
}

let running: Promise<Map<string, SendOutcome>> | null = null

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false

/**
 * Envia a fila em ordem. Para no primeiro item que não saiu por rede (o check-out espera o check-in da mesma
 * visita). Duas chamadas juntas não enviam em dobro: a segunda espera a primeira e roda de novo.
 */
export async function flushOutbox(sender: OutboxSender, onRejected?: (item: OutboxItem, error: unknown) => void): Promise<Map<string, SendOutcome>> {
    while (running) await running.catch(() => undefined)
    running = (async () => {
        await loadOutbox()
        const outcomes = new Map<string, SendOutcome>()
        if (isOffline()) {
            for (const item of snapshot) outcomes.set(item.key, { status: "pending" })
            return outcomes
        }
        let blocked = false
        for (const item of [...snapshot]) {
            if (blocked) {
                outcomes.set(item.key, { status: "pending" })
                continue
            }
            const outcome = await sendOne(item, sender)
            outcomes.set(item.key, outcome)
            if (outcome.status === "pending") blocked = true
            if (outcome.status === "rejected") onRejected?.(item, outcome.error)
        }
        return outcomes
    })()
    try {
        return await running
    } finally {
        running = null
    }
}

/** Só para testes: limpa a fila em memória. */
export function resetOutboxForTests() {
    memory.clear()
    loaded = null
    store = undefined
    publish()
}
