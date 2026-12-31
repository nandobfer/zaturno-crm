import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { MarketingReconciliation as Runs, type Run } from "@/lib/db/models/MarketingReconciliation"
import { environment, batches } from "../dashboard/query"
import { day, localDay, type Filters } from "../dashboard/schemas"
import { activeConditions } from "../utils/expiration"
import { interrupt, paths } from "./job"
import { accumulate, type Slice } from "./rules"
export async function history(ctx: CompanyContext, f: Filters, id?: string, now = new Date()) {
    const env = await environment(ctx, now)
    await interrupt(now, false, ctx.companyId)
    const where = { companyId: env.companyId, ...(id ? { _id: id } : {}), $and: activeConditions(env.policy, "retencaoJornada", paths, now) }
    const docs = await Runs.find(where, "semana inicio fim estado motivo corte fuso versao configuracao")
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
        motivo: r.motivo,
        corte: r.corte.toISOString(),
        conclusao: r.fim?.toISOString(),
        fuso: r.fuso,
        versao: r.versao,
        configuracao: r.configuracao,
    }))
    const resultados: Slice[] = []
    let leads = 0,
        vendas = 0
    if (id)
        for await (const rows of batches(ctx, { ...f, periodo: "personalizado", inicio: items[0].inicio, fim: items[0].fim }, env, now)) {
            leads += rows.length
            vendas += rows.filter((r) => r.vendas).length
            accumulate(
                resultados,
                rows.flatMap((r) => r.envios),
            )
        }
    return {
        items,
        total: await Runs.countDocuments(where),
        page: f.page,
        limit: 25,
        ...(id ? { leads, vendas } : {}),
        resultados: resultados.map((s) => ({ ...s, nome: env.names.get(s.destino) ?? (s.destino === "local" ? "Avaliação local" : "Vínculo indisponível") })),
        aviso: "Recálculo no seu escopo atual, com evidências ainda disponíveis. Fuso da plataforma e atribuição individual não informados quando ausentes. Atrasos e correções podem alterar a comparação.",
        atualizado: now.toISOString(),
    }
}
export type History = Awaited<ReturnType<typeof history>>
