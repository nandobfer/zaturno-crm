import { INDICATION_LABELS, NO_CLASS, NO_CLASS_LABEL, REPURCHASE_LABELS } from "../constants"
import type { ClassificadorSegment } from "../schemas"

/**
 * Filtros do Classificador em texto, para o resumo da campanha (etapa Confirmar e aprovação):
 * ex.: ["Classes: Ouro, Prata", "Indicados: Recompra do produto, Compra a família"].
 */
export function classificadorSegmentParts(filters: ClassificadorSegment | null | undefined, classNames: ReadonlyMap<string, string>): string[] {
    if (!filters) return []
    const parts: string[] = []
    if (filters.classes?.length) parts.push(`Classes: ${filters.classes.map((id) => (id === NO_CLASS ? NO_CLASS_LABEL : (classNames.get(id) ?? "Classe excluída"))).join(", ")}`)
    if (filters.recompra?.length) parts.push(`Recompra: ${filters.recompra.map((status) => REPURCHASE_LABELS[status]).join(", ")}`)
    if (filters.indicados?.motivos.length) parts.push(`Indicados: ${filters.indicados.motivos.map((reason) => INDICATION_LABELS[reason]).join(", ")}`)
    return parts
}
