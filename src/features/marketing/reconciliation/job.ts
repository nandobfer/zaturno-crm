import { randomUUID } from "node:crypto"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingReconciliation as Runs, type Run } from "@/lib/db/models/MarketingReconciliation"
import { MarketingSettings } from "@/lib/db/models/MarketingSettings"
import { recordAudit } from "@/lib/audit/record"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { logger } from "@/lib/logger"
import { observeDashboard } from "@/lib/analytics/metrics"
import { marketingAvailability } from "../conversions/services/availability"
import { META_WINDOW_DAYS } from "../conversions/destinations/meta/constants"
import { FACT_LABELS } from "../conversions/constants"
import { publishMarketingUpdated } from "../services/events"
import { getRetentionPolicy } from "../services/policy-service"
import { expiredCondition, newExpiry } from "../utils/expiration"
import { SALE_STAGE } from "@/features/funnel/board"
import { day } from "../dashboard/schemas"
import { batchFacts, catalog } from "../dashboard/query"
import { group } from "../dashboard/indicators"
import { destination, deliveryNotes } from "../dashboard/evidence"
import { accumulate, coverageGap, lastWeek } from "./rules"
export const paths = { marco: "semana", venceEm: "venceEm", versao: "politicaVersao" }
const released = { token: null, ate: null }
export async function interrupt(now: Date, boot = false, companyId?: string) {
    await dbConnect()
    const affected = await Runs.updateMany(
        { ...(companyId ? { companyId } : {}), estado: "executando", ...(!boot ? { ate: { $lte: now } } : {}) },
        {
            $set: {
                ...released,
                estado: "interrompida",
                motivo: boot ? "Interrompida por reinício do servidor" : "Reserva de processamento encerrada",
                fim: now,
            },
        },
    )
    for (let i = 0; i < affected.modifiedCount; i++) observeDashboard("ads_reconciliacao", "interrompida", Date.now())
}
async function calculate(run: Run, deadline: number) {
    const { companyId, token, _id, semana } = run,
        where = { companyId, _id, token, estado: "executando" } as const,
        start = Date.now()
    const save = async (patch: Partial<Run>) => (await Runs.updateOne(where, { $set: patch })).matchedCount === 1
    try {
        if (!run.cursor) run.inicio = new Date()
        const { windows } = await catalog(companyId)
        for (;;) {
            const leads: ILead[] = await Lead.find(
                { companyId, createdAt: { $gte: semana, $lt: new Date(+semana + 7 * day) }, ...(run.cursor ? { _id: { $gt: run.cursor } } : {}) },
                "companyId etapa",
            )
                .sort({ _id: 1 })
                .limit(200)
                .lean<ILead[]>()
            if (leads.length) {
                const { facts, quotes, deliveries, proofs } = await batchFacts(companyId, leads, new Date())
                run.corte = new Date()
                const byFact = group(deliveries, (d) => String(d.conversionId))
                run.leads += leads.length
                run.vendas += leads.filter((l) => l.etapa === SALE_STAGE && quotes.some((q) => String(q.leadId) === String(l._id))).length
                for (const fact of facts) {
                    const list = byFact.get(String(fact._id)) ?? []
                    const semDestino = !list.some((d) => d.revisao === fact.revisao && d.modo === "transmissao")
                    accumulate(
                        run.resultados,
                        (list.length ? list : [null]).map((d) => ({
                            etapa: FACT_LABELS[fact.acontecimento],
                            semDestino: semDestino && !d?.google && !d?.conexaoId,
                            janelaDias: d?.conexaoId
                                ? META_WINDOW_DAYS
                                : d?.google && windows.get(destination(d))?.version === d.google.configuracao
                                  ? windows.get(destination(d))?.days
                                  : null,
                            destino: d ? destination(d) : "local",
                            modo: d?.modo ?? "simulacao",
                            plataforma: d?.google ? "Google Ads" : d?.conexaoId ? "Meta" : "CRM",
                            atual: fact.vigente && (!d || d.revisao === fact.revisao),
                            situacao: d?.situacao ?? fact.situacao,
                            ...deliveryNotes(d, fact.impedimentos),
                            proof: d ? proofs.get(String(d._id)) : undefined,
                        })),
                    )
                }
                run.cursor = leads.at(-1)!._id
            } else if (!run.cursor) run.corte = new Date()
            const done = leads.length < 200,
                stop = Date.now() >= deadline
            const motivo = done ? coverageGap(run.leads, run.resultados) : null
            const estado = done ? (motivo ? "parcial" : "completa") : stop ? "pendente" : "executando"
            const fim = done ? new Date() : null
            if (
                !(await save({
                    leads: run.leads,
                    vendas: run.vendas,
                    cursor: run.cursor,
                    resultados: run.resultados,
                    motivo,
                    estado,
                    ...(done || stop ? released : { ate: new Date(Date.now() + 120000) }),
                    fim,
                    inicio: run.inicio,
                    corte: run.corte,
                    versao: 2,
                }))
            )
                return
            if (estado === "completa" || estado === "parcial") {
                observeDashboard("ads_reconciliacao", estado, start)
                await recordAudit({
                    userId: SYSTEM_USER,
                    companyId: String(companyId),
                    entidade: "MarketingReconciliacao",
                    entidadeId: String(_id),
                    acao: "EXECUTAR",
                    depois: { estado },
                })
                await publishMarketingUpdated(String(companyId))
                return
            }
            if (stop) return
        }
    } catch (error) {
        await save({ ...released, estado: "erro", motivo: "Falha ao conferir os registros. A rotina tentará novamente.", fim: new Date() })
        observeDashboard("ads_reconciliacao", "erro", start)
        logger.error({ companyId: String(companyId) }, "[marketing] Falha na conferência semanal")
        throw error
    }
}
// Nenhuma reserva nova pode começar antes da recuperação deste processo.
let bootRecovery: Promise<void> | undefined
let bootStarted = false
export function recoverAtBoot() {
    bootStarted = true
    return (bootRecovery ??= interrupt(new Date(), true).catch((error) => {
        bootRecovery = undefined
        throw error
    }))
}

export async function reconcileWeekly(resume = false, now = new Date()) {
    if (bootStarted) await recoverAtBoot()
    await interrupt(now)
    if (resume && !(await Runs.exists({ estado: { $in: ["pendente", "interrompida", "erro"] } }))) return "Sem conferências pendentes"
    const policy = await getRetentionPolicy(),
        semana = lastWeek(now),
        deadline = Date.now() + 25000
    await Runs.deleteMany(expiredCondition(policy, "retencaoJornada", paths, now))
    if (!resume) {
        for (const { companyId, versao } of await MarketingSettings.find({ ativo: true }, "companyId versao").lean()) {
            if (!(await Company.exists({ _id: companyId, ativa: true })) || (await marketingAvailability(String(companyId), now)).impedimento) continue
            const expiry = newExpiry(policy, "retencaoJornada", semana)
            if (expiry.venceEm <= now) continue
            const reset = {
                estado: "pendente",
                inicio: now,
                corte: now,
                fim: null,
                ...released,
                cursor: null,
                leads: 0,
                vendas: 0,
                resultados: [],
                motivo: null,
                versao: 2,
                configuracao: versao,
                fuso: "America/Sao_Paulo",
            }
            await Runs.updateOne(
                { companyId, semana },
                { $setOnInsert: { companyId, semana, ...reset, politicaVersao: policy.versao, venceEm: expiry.venceEm } },
                { upsert: true },
            )
            await Runs.updateMany(
                { companyId, semana: { $lt: semana }, estado: { $in: ["parcial", "completa"] }, fim: { $lt: new Date(+semana + 7 * day) } },
                { $set: reset },
            )
        }
    }
    let total = 0,
        errors = 0
    const filter = { estado: { $in: ["pendente", "interrompida", "erro"] }, token: null } as const
    for (const row of await Runs.find(filter, "companyId").sort({ inicio: 1, semana: -1 }).lean()) {
        if (Date.now() >= deadline) break
        const { companyId, _id } = row
        if (!(await Company.exists({ _id: companyId, ativa: true })) || (await marketingAvailability(String(companyId), now)).impedimento) continue
        const run = await Runs.findOneAndUpdate(
            { ...filter, companyId, _id },
            { $set: { token: randomUUID(), ate: new Date(Date.now() + 120000), estado: "executando", motivo: null, fim: null } },
            { returnDocument: "after" },
        ).lean<Run>()
        if (run)
            try {
                await calculate(run, deadline)
                total++
            } catch {
                errors++
            }
    }
    if (errors) throw new Error(`Falha em ${errors} conferências de Marketing. Consulte o histórico.`)
    return `Conferências trabalhadas: ${total}`
}
