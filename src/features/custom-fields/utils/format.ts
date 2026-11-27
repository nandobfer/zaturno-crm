import { formatDistanceStrict } from "date-fns"
import { ptBR } from "date-fns/locale"
import { formatNumberBR } from "@/lib/format"
import { CONNECTORS } from "@/features/data-sources/constants"
import type { CustomFieldDto, CustomFieldValue } from "../types"
import { customFieldLink, type CustomFieldLink } from "./link"

/** Colunas da fonte com exibição própria (ex.: frequência de compra → "a cada ~41 dias"), pela coluna ligada ao campo. */
const SOURCE_FORMATS = new Map(Object.values(CONNECTORS).flatMap((connector) => connector.colunasCampos.filter((column) => column.formato).map((column) => [column.coluna, column.formato!] as const)))

/**
 * Valor de um campo para exibição (ficha) e, na fase 4, para o template: `null` quando vazio.
 * Data `yyyy-MM-dd` → `dd/MM/yyyy` (sem fuso), moeda → `R$ 1.234,56`, lista múltipla → "A, B e C".
 */
export function formatCustomFieldValue(def: Pick<CustomFieldDto, "tipo"> & Partial<Pick<CustomFieldDto, "colunaFonte">>, value: CustomFieldValue | undefined): string | null {
    if (def.colunaFonte && SOURCE_FORMATS.get(def.colunaFonte) === "frequencia") {
        // `null` gravado pela sincronização = menos de 2 dias com compra na janela; ausente = ainda não sincronizado.
        if (value === null) return "Sem histórico suficiente"
        if (typeof value === "number") return `a cada ~${value} ${value === 1 ? "dia" : "dias"}`
    }
    if (value === null || value === undefined || value === "") return null
    switch (def.tipo) {
        case "numero":
            return typeof value === "number" ? new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 6 }).format(value) : String(value)
        case "moeda":
            return typeof value === "number" ? `R$ ${formatNumberBR(value)}` : String(value)
        case "data": {
            const [year, month, day] = String(value).split("-")
            return day ? `${day}/${month}/${year}` : String(value)
        }
        case "sim_nao":
            return value === true ? "Sim" : value === false ? "Não" : String(value)
        case "lista_multipla": {
            const items = Array.isArray(value) ? value : [String(value)]
            if (items.length === 0) return null
            return items.length === 1 ? items[0]! : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`
        }
        default:
            return String(value)
    }
}

/**
 * Opções escolhidas de um campo de lista (única ou múltipla), para mostrar uma a uma (badges do card do
 * funil). Vazio ou outro tipo → `null` (quem chama decide o que mostrar).
 */
export function customFieldOptions(def: Pick<CustomFieldDto, "tipo">, value: CustomFieldValue | undefined): string[] | null {
    if (def.tipo !== "lista" && def.tipo !== "lista_multipla") return null
    if (value === null || value === undefined) return null
    const items = (Array.isArray(value) ? value : [value]).map((item) => String(item).trim()).filter(Boolean)
    return items.length ? items : null
}

/**
 * Tipos que ocupam a linha inteira no card do funil e nunca são cortados (ZC-56): texto (URL, e-mail,
 * observação) quebra as linhas que precisar; lista e lista múltipla viram badges. Os demais (número,
 * moeda, data, sim/não) são curtos por natureza e ficam na grade de 2 colunas, em uma linha.
 */
export function customFieldFullRow(tipo: CustomFieldDto["tipo"]): boolean {
    return tipo === "texto" || tipo === "lista" || tipo === "lista_multipla"
}

export interface CustomFieldHighlight {
    texto: string
    /** Destaque visual: tom do campo sim/não ("sim" alerta/positivo), selo da lista ou neutro. */
    estilo: "selo" | "alerta" | "positivo" | "neutro" | "apagado"
    /** Rótulo do campo (dica e leitor de tela quando o texto é só o valor). */
    rotulo: string
    /** Campo Texto cujo valor é um site (ZC-68): a faixa mostra "Rótulo: " + o link. `null` nos demais. */
    link: CustomFieldLink | null
}

/**
 * Como um campo destacado aparece na faixa abaixo do nome do cliente, pelo tipo: lista vira selo,
 * sim/não usa o tom do "sim", data pode virar tempo decorrido ("há 2 anos"). Vazio → `null` (some).
 */
export function customFieldHighlight(def: Pick<CustomFieldDto, "tipo" | "rotulo" | "apresentacao"> & Partial<Pick<CustomFieldDto, "colunaFonte">>, value: CustomFieldValue | undefined, now: Date = new Date()): CustomFieldHighlight | null {
    const text = formatCustomFieldValue(def, value)
    if (text === null) return null
    const rotulo = def.rotulo
    switch (def.tipo) {
        case "lista":
        case "lista_multipla":
            return { texto: text, estilo: "selo", rotulo, link: null }
        case "sim_nao":
            return value === true ? { texto: rotulo, estilo: def.apresentacao.tom === "neutro" ? "neutro" : def.apresentacao.tom, rotulo, link: null } : { texto: `${rotulo}: não`, estilo: "apagado", rotulo, link: null }
        case "data": {
            if (!def.apresentacao.tempoDecorrido) return { texto: `${rotulo} ${text}`, estilo: "neutro", rotulo, link: null }
            const [year, month, day] = String(value).split("-").map(Number)
            const distance = formatDistanceStrict(new Date(Date.UTC(year!, month! - 1, day!)), now, { locale: ptBR, addSuffix: true, roundingMethod: "floor" })
            return { texto: `${rotulo} ${text} · ${distance}`, estilo: "neutro", rotulo, link: null }
        }
        default:
            return { texto: `${rotulo}: ${text}`, estilo: "neutro", rotulo, link: customFieldLink(def, value) }
    }
}
