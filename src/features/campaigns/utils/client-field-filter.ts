import type { AppliedFilterKey } from "./audience"

/** Textos do filtro "Dados do cliente" do segmento (ZC-87) — módulo PURO, usado pelo painel e pelo resumo. */

const CLIENT_FIELD_PREFIX = "camposCliente:"

/** Chave do campo do cliente de uma linha do painel (`camposCliente:categoria` → `categoria`); outra chave → `null`. */
export const clientFieldOfKey = (key: AppliedFilterKey): string | null => (key.startsWith(CLIENT_FIELD_PREFIX) ? key.slice(CLIENT_FIELD_PREFIX.length) : null)

/** Rótulo de reserva quando o nome do campo não está disponível (campo arquivado, desmarcado ou ainda carregando). */
export const CLIENT_FIELD_FALLBACK_LABEL = "Campo do cliente"

/** Opções escolhidas: até 3 pelo nome ("Varejo, Atacado"), mais que isso "N opções". */
export const clientFieldValuesText = (valores: readonly string[]) => (valores.length <= 3 ? valores.join(", ") : `${valores.length.toLocaleString("pt-BR")} opções`)

type ClientFields = Array<{ chave: string; valores: string[] }>

/** Troca as opções de um campo, na mesma posição (vazio tira o campo; nenhum campo = sem o filtro). */
export function setClientField(current: ClientFields | undefined, chave: string, valores: string[]): ClientFields | undefined {
    const list = current ?? []
    const exists = list.some((campo) => campo.chave === chave)
    const next = !valores.length ? list.filter((campo) => campo.chave !== chave) : exists ? list.map((campo) => (campo.chave === chave ? { chave, valores } : campo)) : [...list, { chave, valores }]
    return next.length ? next : undefined
}

/** Consultas do público que recebem o segmento serializado na chave (`["campaigns", slug, tipo, json]`). */
const SEGMENT_QUERIES = ["audience", "audience-clients", "stock-demand"]

/**
 * A consulta do público depende dos campos do cliente (ZC-87)? Base do tempo real: cliente editado, importado ou
 * sincronizado só recalcula o público que filtra por eles. Prévia, lista e demanda olham o segmento da chave; os
 * cartões de públicos prontos olham os filtros devolvidos.
 */
export function audienceQueryUsesClientFields(queryKey: readonly unknown[], data: unknown, slug: string): boolean {
    if (queryKey[0] !== "campaigns" || queryKey[1] !== slug) return false
    if (SEGMENT_QUERIES.includes(String(queryKey[2]))) return typeof queryKey[3] === "string" && queryKey[3].includes('"camposCliente":[{')
    if (queryKey[2] === "ready-audiences") return Array.isArray(data) && data.some((item: { filtros?: { camposCliente?: unknown[] } } | null) => Boolean(item?.filtros?.camposCliente?.length))
    return false
}
