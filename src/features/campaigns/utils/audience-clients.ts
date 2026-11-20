import { normalizeText } from "@/lib/constants/ufs"
import type { AudienceClientRowDto } from "../types"

/** Busca da lista "Clientes do público" (#197): cliente (razão social ou fantasia), cidade ou vendedor, sem acento/caixa. */
export function filterAudienceRows(rows: readonly AudienceClientRowDto[], busca: string): readonly AudienceClientRowDto[] {
    const term = normalizeText(busca)
    if (!term) return rows
    return rows.filter((row) => [row.razaoSocial, row.nomeFantasia ?? "", row.cidade, row.vendedor?.nome ?? ""].some((text) => normalizeText(text).includes(term)))
}
