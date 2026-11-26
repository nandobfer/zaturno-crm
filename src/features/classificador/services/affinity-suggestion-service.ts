import { Types } from "mongoose"
import { z } from "zod"
import { dbConnect } from "@/lib/db"
import { ClientPurchase } from "@/lib/db/models/ClientPurchase"
import { ClassificadorAffinity } from "@/lib/db/models/ClassificadorAffinity"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { askJevSystemOne } from "@/lib/ai/jev"
import { classifyAiFailure, runWithAiFallback, type AiAttempt } from "@/lib/ai/fallback"
import { generateAi } from "@/lib/ai/generate"
import { classifyNoul, type JevQuestion } from "@/lib/ai/jev-decisions"
import { loggerFor } from "@/lib/logger"
import { AFFINITY_AUDIT_ENTITY, CLASSIFICADOR_AFFINITIES_EVENT } from "../constants"
import { extractJson, readyFeature, type AiFeatureReady } from "./ai-call"
import { sortedPair } from "./affinity-service"
import { loadCatalogFamilies, publishClassificadorEvent } from "./catalog"
import { assertCanConfigure } from "./settings-service"

/**
 * "Sugerir produtos afins": o CRM conta, no histórico guardado, quantos clientes compraram cada par
 * de produtos ATIVOS do catálogo (sem identificar cliente) e manda os candidatos ao subagente:
 * - provedor de texto: escolhe os pares que fazem sentido e escreve a justificativa;
 * - JEV: responde sim/não por par (só "sim" seguro entra); a justificativa sai do CRM.
 * Pares novos chegam INATIVOS com o selo; pares já na lista (ativos ou não) nunca duplicam.
 */

const MAX_CANDIDATES = 30
const MIN_CLIENTS = 2
const JEV_THRESHOLDS = { sim: 0.7, nao: 0.3 }

export interface PairCandidate {
    produtoA: string
    produtoB: string
    clientes: number
}

/** Chaves `a|b` (ordenadas) dos pares de produtos ativos de um conjunto. */
function pairKeys(products: Iterable<string>, active: ReadonlySet<string>): string[] {
    const list = [...new Set(products)].filter((id) => active.has(id)).sort()
    const keys: string[] = []
    for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) keys.push(`${list[i]}|${list[j]}`)
    return keys
}

/** Os mais frequentes, sem os que já estão na lista e com o mínimo de clientes. */
function topCandidates(counts: ReadonlyMap<string, number>, existing: ReadonlySet<string>): PairCandidate[] {
    return [...counts]
        .filter(([key, clientes]) => clientes >= MIN_CLIENTS && !existing.has(key))
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_CANDIDATES)
        .map(([key, clientes]) => {
            const [produtoA, produtoB] = key.split("|") as [string, string]
            return { produtoA, produtoB, clientes }
        })
}

/** Pares comprados pelos mesmos clientes, dos mais frequentes aos menos (só produtos ativos). */
export function cooccurrence(productsByClient: ReadonlyMap<string, ReadonlySet<string>>, active: ReadonlySet<string>, existing: ReadonlySet<string>): PairCandidate[] {
    const counts = new Map<string, number>()
    for (const products of productsByClient.values()) for (const key of pairKeys(products, active)) counts.set(key, (counts.get(key) ?? 0) + 1)
    return topCandidates(counts, existing)
}

export const pairJustification = (clientes: number) => `Comprados juntos por ${clientes.toLocaleString("pt-BR")} clientes.`

const textAnswerSchema = z.array(z.object({ par: z.coerce.number().int(), justificativa: z.string().trim().min(1).max(200) }))

type ChosenPairs = Array<PairCandidate & { justificativa: string }>

async function chooseWithText(ready: AiFeatureReady, candidates: PairCandidate[], describe: (id: string) => { nome: string; categoria: string | null }, companyId: string): Promise<AiAttempt<ChosenPairs>> {
    const prompt = JSON.stringify({
        tarefa: "Escolha os pares que fazem sentido como produtos afins e justifique cada um.",
        pares: candidates.map((pair, index) => ({ par: index, produtoA: describe(pair.produtoA), produtoB: describe(pair.produtoB), clientesQueCompraramOsDois: pair.clientes })),
        formatoResposta: [{ par: 0, justificativa: "texto curto" }],
    })
    // Sem fallback aqui: a troca (que pode ser para o JEV) é feita por `chooseAffinities`.
    const result = await generateAi({ ...ready, fallbacks: [], prompt, timeoutMs: 45_000, usage: { feature: "classificador-affinities", companyId } })
    if (!result.ok) return { ok: false, error: result.error, failure: result.failure }
    const parsed = textAnswerSchema.safeParse(extractJson(result.text))
    if (!parsed.success) return { ok: false, error: "A IA não devolveu uma sugestão válida", failure: "invalid" }
    return { ok: true, value: parsed.data.filter((item) => candidates[item.par]).map((item) => ({ ...candidates[item.par]!, justificativa: item.justificativa })) }
}

/** Escolhe os pares com o provedor do uso e, se ele falhar no provedor, com os de reserva em ordem (texto ↔ JEV). */
export async function chooseAffinities(ready: AiFeatureReady, candidates: PairCandidate[], describe: (id: string) => { nome: string; categoria: string | null }, companyId: string): Promise<ChosenPairs | null> {
    const result = await runWithAiFallback<ChosenPairs>(
        { provider: ready.provider, model: ready.model, variant: ready.variant },
        ready.fallbacks,
        async (choice) => {
            const current: AiFeatureReady = { ...ready, provider: choice.provider, model: choice.model, variant: choice.variant ?? null }
            if (choice.provider !== "jev") return chooseWithText(current, candidates, describe, companyId)
            try {
                return { ok: true, value: await chooseWithJev(current, candidates, describe, companyId) }
            } catch (error) {
                return { ok: false, error: error instanceof Error ? error.message : String(error), failure: classifyAiFailure(error) }
            }
        },
        { onSwitch: ({ from, to, reason, index }) => loggerFor({ companyId }).warn({ from: `${from.provider}/${from.model}`, to: `${to.provider}/${to.model}`, index, reason }, "[classificador] Produtos afins: tentativa falhou, usando o próximo provedor de reserva") },
    )
    if (!result.ok) loggerFor({ companyId }).warn({ err: result.error, failure: result.failure }, "[classificador] Falha na sugestão de produtos afins")
    return result.ok ? result.value : null
}

async function chooseWithJev(ready: AiFeatureReady, candidates: PairCandidate[], describe: (id: string) => { nome: string; categoria: string | null }, companyId: string) {
    const questions: Record<string, JevQuestion> = Object.fromEntries(
        candidates.map((pair, index) => [
            `par_${index}`,
            {
                type: "noul",
                instructions: { pergunta: `Os produtos "${describe(pair.produtoA).nome}" e "${describe(pair.produtoB).nome}" são afins, isto é, quem compra um tende a precisar do outro?`, instrucoes: ready.instructions },
                criteria: { true: "Os produtos se complementam ou costumam ser usados juntos", false: "A compra conjunta é coincidência, sem relação de uso" },
            },
        ]),
    )
    const response = await askJevSystemOne({
        model: ready.model,
        state: { pares: candidates.map((pair, index) => ({ id: `par_${index}`, produtoA: describe(pair.produtoA), produtoB: describe(pair.produtoB), clientesQueCompraramOsDois: pair.clientes })) },
        questions,
        usage: { feature: "classificador-affinities", companyId },
        timeoutMs: 15_000,
    })
    return candidates.flatMap((pair, index) => {
        const answer = response.answers[`par_${index}`]
        return answer?.type === "noul" && classifyNoul(answer.noul, JEV_THRESHOLDS) === "sim" ? [{ ...pair, justificativa: pairJustification(pair.clientes) }] : []
    })
}

export async function suggestAffinities(ctx: CompanyContext): Promise<{ sugeridos: number }> {
    await assertCanConfigure(ctx)
    const ready = await readyFeature("classificador-affinities")
    if (!ready) throw new DomainError(409, "A sugestão de produtos afins está indisponível. Ligue o uso em Integrações › Inteligência artificial › Agente Classificador.", "AI_UNAVAILABLE")
    await dbConnect()
    const companyId = new Types.ObjectId(ctx.companyId)
    const [existing, catalog] = await Promise.all([
        ClassificadorAffinity.find({ companyId }).select("produtoA produtoB").lean() as Promise<Array<{ produtoA: Types.ObjectId; produtoB: Types.ObjectId }>>,
        loadCatalogFamilies(ctx.companyId),
    ])
    const existingKeys = new Set(existing.map((pair) => sortedPair(String(pair.produtoA), String(pair.produtoB)).join("|")))
    const rows = (await ClientPurchase.find({ companyId, productId: { $ne: null } }).select("clientId productId").lean()) as Array<{ clientId: Types.ObjectId; productId: Types.ObjectId }>
    const byClient = new Map<string, Set<string>>()
    for (const row of rows) byClient.set(String(row.clientId), (byClient.get(String(row.clientId)) ?? new Set()).add(String(row.productId)))
    const candidates = cooccurrence(byClient, catalog.active, existingKeys)
    if (candidates.length === 0) return { sugeridos: 0 }
    const describe = (id: string) => ({ nome: catalog.names.get(id)?.nome ?? id, categoria: catalog.familyOf(id) })
    const chosen = await chooseAffinities(ready, candidates, describe, ctx.companyId)
    if (!chosen) throw new DomainError(502, "A IA não devolveu uma sugestão válida. Tente de novo.", "AI_INVALID_SUGGESTION")
    let sugeridos = 0
    for (const pair of chosen) {
        const [a, b] = sortedPair(pair.produtoA, pair.produtoB)
        const result = await ClassificadorAffinity.updateOne(
            { companyId, produtoA: new Types.ObjectId(a), produtoB: new Types.ObjectId(b) },
            { $setOnInsert: { companyId, produtoA: new Types.ObjectId(a), produtoB: new Types.ObjectId(b), justificativa: pair.justificativa, ativo: false, sugeridoPorIa: true, clientes: pair.clientes, criadoPor: ctx.auth.userId, criadoEm: new Date(), atualizadoEm: new Date() } },
            { upsert: true },
        )
        if (result.upsertedCount) sugeridos += 1
    }
    if (sugeridos) {
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: AFFINITY_AUDIT_ENTITY, entidadeId: ctx.companyId, acao: "CRIAR", depois: { sugeridosPorIa: sugeridos, provedor: ready.provider } })
        await publishClassificadorEvent(ctx.companyId, CLASSIFICADOR_AFFINITIES_EVENT, {})
    }
    return { sugeridos }
}
