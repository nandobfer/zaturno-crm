import type { CustomSection } from "../schemas"
import type { ReportSection } from "../types"
import { tableSection } from "../utils/format"
import type { BuiltReport } from "./dashboard"

/**
 * `personalizado` (ZC-30): seções montadas pelo agente com dados que ele já consultou por outras ferramentas. O
 * schema valida os limites; aqui a linha de total é RECALCULADA (o modelo nunca informa total).
 */
export function buildCustom(secoes: CustomSection[]): BuiltReport {
    const built: ReportSection[] = secoes.map((section) => {
        if (section.tipo === "tabela") return tableSection(section.titulo, section.colunas, section.linhas)
        if (section.tipo === "indicadores") return { tipo: "indicadores", titulo: section.titulo, itens: section.itens }
        return { tipo: "texto", titulo: section.titulo ?? null, texto: section.texto }
    })
    const tables = secoes.filter((section) => section.tipo === "tabela").length
    return { secoes: built, resumo: `${secoes.length} seções${tables ? `, ${tables} com tabela` : ""}.` }
}
