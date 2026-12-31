import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { MarketingReconciliation as Runs, type Run } from "@/lib/db/models/MarketingReconciliation"
import { environment, batches } from "../dashboard/query"
import { day, localDay, type Filters } from "../dashboard/schemas"
import { activeConditions, isExpiredByDate } from "../utils/expiration"
import { FACT_LABELS } from "../conversions/constants"
import { interrupt, paths } from "./job"
import { accumulate, coverageGap, type Slice } from "./rules"

async function unrestricted(ctx: CompanyContext, key: "marketing.view" | "funnel.view" | "agenda.own") {
    if (!ctx.can(key)) return false
    const scope = await ctx.scope(key)
    return scope.allowed && [scope.dimensions.filial, scope.dimensions.carteira].every((d) => !d || d.kind === "global")
}

export async function history(ctx: CompanyContext, f: Filters, id?: string, now = new Date()) {
    const env = await environment(ctx, now)
    await interrupt(now, false, ctx.companyId)
    const where = { companyId: env.companyId, ...(id ? { _id: id } : {}), $and: activeConditions(env.policy, "retencaoJornada", paths, now) }
    const filtered = Object.entries(f).some(([key, value]) => value && !["periodo", "inicio", "fim", "criterio", "page", "interacao"].includes(key))
    const global = !filtered && (await unrestricted(ctx, "marketing.view")) && (await unrestricted(ctx, "funnel.view"))
    const docs = await Runs.find(where, "semana inicio fim estado motivo corte fuso versao configuracao" + (id && global ? " leads vendas resultados" : ""))
        .sort({ semana: -1 })
        .skip(id ? 0 : (f.page - 1) * 25)
        .limit(25)
        .lean<Run[]>()
    if (id && !docs.length) throw new DomainError(404, "Conferência não encontrada")
    const items = docs.map((r) => ({
        id: String(r._id),
        inicio: localDay(r.semana),
        fim: localDay(new Date(+r.semana + 6 * day)),
        estado: r.estado,
        motivo: global || r.estado !== "parcial" ? r.motivo : null,
        coletaInicio: r.inicio.toISOString(),
        coletaFim: ["parcial", "completa"].includes(r.estado) ? (r.versao >= 2 ? r.corte : r.fim)?.toISOString() : undefined,
        conclusao: ["parcial", "completa"].includes(r.estado) ? r.fim?.toISOString() : undefined,
        fimTentativa: r.estado === "erro" || r.estado === "interrompida" ? r.fim?.toISOString() : undefined,
        fuso: r.fuso,
        versao: r.versao,
        configuracao: r.configuracao,
    }))
    const run = docs[0]
    const saved =
        !!id &&
        global &&
        ["parcial", "completa"].includes(run.estado) &&
        !isExpiredByDate(env.policy, "retencaoEvidencias", run.semana, now) &&
        (!run.resultados.some((s) => s.etapa === FACT_LABELS.compromisso) || (ctx.can("agenda.team") && (await unrestricted(ctx, "agenda.own"))))
    const resultados: Slice[] = saved ? run.resultados : []
    let leads = saved ? run.leads : 0,
        vendas = saved ? run.vendas : 0
    if (id && !saved)
        for await (const rows of batches(ctx, { ...f, periodo: "personalizado", inicio: items[0].inicio, fim: items[0].fim }, env, now)) {
            leads += rows.length
            vendas += rows.filter((r) => r.vendas).length
            const entries = rows.flatMap((r) => r.envios)
            const real = new Set(entries.filter((e) => e.atual && e.modo === "transmissao").map((e) => e.conversionId))
            accumulate(resultados, entries.map((e) => ({ ...e, semDestino: e.plataforma === "CRM" && !real.has(e.conversionId) })))
        }
    return {
        items,
        total: await Runs.countDocuments(where),
        page: f.page,
        limit: 25,
        ...(id
            ? { leads, vendas, origem: saved ? "coleta" : "atual", situacao: saved ? run.estado : coverageGap(leads, resultados) ? "parcial" : "completa" }
            : {}),
        resultados: resultados.map((s) => ({ ...s, nome: env.names.get(s.destino) ?? (s.destino === "local" ? "Avaliação local" : "Vínculo indisponível") })),
        aviso:
            id && !saved
                ? "Conferência salva indisponível neste recorte ou prazo. Os números abaixo são do recálculo atual."
                : "Cada lote reflete o momento em que foi consultado. Aceites posteriores à leitura do lote podem ficar fora da conferência.",
        atualizado: saved ? undefined : now.toISOString(),
    }
}
export type History = Awaited<ReturnType<typeof history>>
