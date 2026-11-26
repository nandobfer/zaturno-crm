import type { CompanyContext } from "@/lib/auth/context"
import type { RepurchaseStatus } from "../constants"
import { NO_CLASS, NO_CLASS_LABEL } from "../constants"
import { classifyBase } from "../engine/classify-base"
import { previewCounts, type ClassifiedSnapshot } from "../engine/preview"
import type { PreviewInput } from "../schemas"
import type { PreviewDto } from "../types"
import { loadBaseData } from "./base-data"
import { loadCatalogFamilies } from "./catalog"
import { assertCanConfigure } from "./settings-service"
import { loadClassificador } from "./settings-store"

/**
 * Prévia antes de salvar: classifica a base com a configuração em edição, EM MEMÓRIA, e compara com a
 * situação atual (o que está gravado nos clientes). Nada é gravado.
 */
export async function previewClassification(ctx: CompanyContext, input: PreviewInput, now: Date = new Date()): Promise<PreviewDto> {
    await assertCanConfigure(ctx)
    const [current, catalog] = await Promise.all([loadClassificador(ctx.companyId), loadCatalogFamilies(ctx.companyId)])
    const base = await loadBaseData(ctx.companyId, input.janelaMeses, now)
    // Classe nova (sem id) recebe um id provisório só para a contagem.
    const classes = input.classes.map((item, index) => ({ id: item.id ?? `nova-${index}`, nome: item.nome, cor: item.cor, notaMin: item.notaMin }))
    const next = classifyBase({
        clients: base.clients,
        purchasesByClient: base.purchasesByClient,
        responsesByClient: base.responsesByClient,
        familyOf: catalog.familyOf,
        inCatalog: (productId) => catalog.names.has(productId),
        config: { ...input, classes },
        now,
    })
    const currentSnapshots = new Map<string, ClassifiedSnapshot | null>(
        [...base.stored].map(([id, stored]) => [id, current.ativo && stored ? { classeId: stored.classeId, recompra: stored.recompra as RepurchaseStatus } : null]),
    )
    const counts = previewCounts({ current: currentSnapshots, next, currentClasses: current.ativo ? current.classes : [], nextClasses: classes })
    const names = new Map([...current.classes, ...classes].map((item) => [item.id, item]))
    const ordered = [...classes].sort((a, b) => b.notaMin - a.notaMin).map((item) => item.id)
    const order = (id: string) => (id === NO_CLASS ? Number.MAX_SAFE_INTEGER : ordered.indexOf(id) === -1 ? ordered.length : ordered.indexOf(id))
    return {
        classes: counts.classes
            .filter((row) => row.nova > 0 || row.atual > 0 || ordered.includes(row.id) || row.id === NO_CLASS)
            .sort((a, b) => order(a.id) - order(b.id))
            .map((row) => ({ ...row, nome: row.id === NO_CLASS ? NO_CLASS_LABEL : (names.get(row.id)?.nome ?? NO_CLASS_LABEL), cor: row.id === NO_CLASS ? "cinza" : (names.get(row.id)?.cor ?? "cinza") })),
        recompra: counts.recompra,
        sobem: counts.sobem,
        descem: counts.descem,
        total: base.clients.length,
    }
}
