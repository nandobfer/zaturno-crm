import Fuse from "fuse.js"
import { normalizeSearch } from "@/features/clients/utils/search"
import type { CampaignClientDto } from "../types"
import { NO_CLASS } from "@/features/classificador/constants"

/** Filtro de situação e busca da tela "Clientes" da campanha (no cliente: a lista já vem no escopo). */

export const CLIENT_SITUATIONS = ["todos", "contatados", "nao_contatados", "convertidos"] as const
export type ClientSituation = (typeof CLIENT_SITUATIONS)[number]

export const CLIENT_SITUATION_LABEL: Record<ClientSituation, string> = {
    todos: "Todos",
    contatados: "Contatados",
    nao_contatados: "Não contatados",
    convertidos: "Convertidos",
}

const MATCH: Record<ClientSituation, (client: CampaignClientDto) => boolean> = {
    todos: () => true,
    contatados: (client) => client.contatado,
    nao_contatados: (client) => !client.contatado,
    convertidos: (client) => client.convertido,
}

export function situationCounts(clients: readonly CampaignClientDto[]): Record<ClientSituation, number> {
    return Object.fromEntries(CLIENT_SITUATIONS.map((situation) => [situation, clients.filter(MATCH[situation]).length])) as Record<ClientSituation, number>
}

/** Valor do filtro "Motivo" para quem não foi indicado. */
export const NOT_INDICATED = "nao_indicado"

/** Classe (pelo nome congelado; `sem_classe`) e motivo do Classificador (`nao_indicado`), congelados na aprovação. */
function matchesClassificador(client: CampaignClientDto, classe: readonly string[], motivo: readonly string[]): boolean {
    if (classe.length && !classe.includes(client.classificador?.classe?.nome ?? NO_CLASS)) return false
    if (motivo.length && !motivo.includes(client.classificador?.motivo ?? NOT_INDICATED)) return false
    return true
}

/** Classes congeladas presentes na lista (opções do filtro), na ordem em que aparecem. */
export function frozenClasses(clients: readonly CampaignClientDto[]): Array<{ nome: string; cor: string }> {
    const seen = new Map<string, string>()
    for (const client of clients) if (client.classificador?.classe && !seen.has(client.classificador.classe.nome)) seen.set(client.classificador.classe.nome, client.classificador.classe.cor)
    return [...seen].map(([nome, cor]) => ({ nome, cor }))
}

/** Termo que é um documento (com ou sem máscara): só dígitos e pontuação, com 4+ dígitos. */
function documentDigits(term: string): string | null {
    const digits = term.replace(/\D/g, "")
    return digits.length >= 4 && /^[\d\s./-]+$/.test(term.trim()) ? digits : null
}

/**
 * Busca tolerante a erro de digitação (fuse.js) por razão social, nome fantasia e vendedor; por
 * documento, casa os dígitos (com ou sem máscara).
 */
export function filterCampaignClients(
    clients: readonly CampaignClientDto[],
    { busca, situacao, classe = [], motivo = [] }: { busca: string; situacao: ClientSituation; classe?: readonly string[]; motivo?: readonly string[] },
): CampaignClientDto[] {
    const bySituation = clients.filter(MATCH[situacao]).filter((client) => matchesClassificador(client, classe, motivo))
    const term = busca.trim()
    if (!term) return bySituation
    const digits = documentDigits(term)
    if (digits) return bySituation.filter((client) => Boolean(client.documento?.includes(digits)))
    const fuse = new Fuse(
        bySituation.map((client) => ({ client, razao: normalizeSearch(client.razaoSocial), fantasia: normalizeSearch(client.nomeFantasia ?? ""), vendedor: normalizeSearch(client.vendedor?.nome ?? "") })),
        { keys: ["razao", "fantasia", "vendedor"], threshold: 0.35, ignoreLocation: true },
    )
    return fuse.search(normalizeSearch(term)).map((result) => result.item.client)
}
