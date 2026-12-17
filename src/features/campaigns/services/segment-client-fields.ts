import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Campaign } from "@/lib/db/models/Campaign"
import { AudiencePreset } from "@/lib/db/models/AudiencePreset"
import { CustomField, type ICustomField } from "@/lib/db/models/CustomField"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { normalizeText } from "@/lib/constants/ufs"
import { LIST_TYPES, type CustomFieldType } from "@/features/custom-fields/constants"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import type { SegmentInput } from "../schemas"
import type { SegmentClientFieldDto } from "../types"

/**
 * Filtro "Dados do cliente" do segmento (ZC-87): campos personalizados de cliente do tipo lista ou lista
 * múltipla. Cada campo soma (E) com os demais filtros; dentro dele, vale qualquer opção (OU).
 */

type ClientFields = NonNullable<SegmentInput["filtros"]["camposCliente"]>

const isListType = (tipo: string): tipo is SegmentClientFieldDto["tipo"] => LIST_TYPES.includes(tipo as CustomFieldType)

/** Campos que a etapa Segmento oferece: ativos, de lista, com "Filtro na lista" e sem permissão própria. */
export async function listSegmentClientFields(ctx: Pick<CompanyContext, "companyId">): Promise<SegmentClientFieldDto[]> {
    const fields = await getActiveCustomFields(ctx.companyId, "clientes")
    return fields.flatMap((field) => (isListType(field.tipo) && field.usos.filtro && !field.permissao ? [{ chave: field.chave, rotulo: field.rotulo, tipo: field.tipo, opcoes: field.opcoes }] : []))
}

const invalid = (message: string) => new DomainError(422, message, "SEGMENT_FIELD_INVALID")

type FieldDef = Pick<ICustomField, "chave" | "rotulo" | "tipo" | "opcoes" | "permissao" | "arquivadoEm"> & { usos?: { filtro?: boolean } | null }

/** Elegível para filtro novo: a mesma regra do catálogo (`toCustomFieldDto`: ativo e `usos.filtro` ligado; sem a marca = desligado). */
const eligible = (def: FieldDef) => !def.arquivadoEm && Boolean(def.usos?.filtro)

/**
 * Opções do campo já gravadas em segmentos da empresa (campanhas e públicos prontos), sem acento/caixa: base para
 * aceitar o filtro de um campo que deixou de ser elegível (arquivado ou sem "Filtro na lista") sem abrir um filtro novo.
 */
async function storedOptions(companyId: string, chave: string): Promise<Set<string>> {
    const [campaigns, presets] = await Promise.all([
        Campaign.find({ companyId, "segmento.filtros.camposCliente.chave": chave }).select("segmento.filtros.camposCliente").lean(),
        AudiencePreset.find({ companyId, "filtros.camposCliente.chave": chave }).select("filtros.camposCliente").lean(),
    ])
    const stored = [
        ...(campaigns as Array<{ segmento?: { filtros?: { camposCliente?: ClientFields } } }>).map((item) => item.segmento?.filtros?.camposCliente),
        ...(presets as Array<{ filtros?: { camposCliente?: ClientFields } }>).map((item) => item.filtros?.camposCliente),
    ]
    return new Set(stored.flatMap((campos) => (Array.isArray(campos) ? campos : [])).flatMap((campo) => (campo.chave === chave ? campo.valores.map(normalizeText) : [])))
}

/**
 * Valida os campos do cliente (gravar e segmento recebido) e devolve as opções na grafia da definição (sem
 * acento/caixa vale). O campo precisa existir na empresa, ser de lista e não ter permissão própria. Filtro novo exige o
 * mesmo critério do catálogo (ativo e com "Filtro na lista"); campo arquivado ou desmarcado só vale com as opções que
 * já estavam gravadas num segmento da empresa — o rascunho antigo continua salvando e calculando (D2).
 */
export async function normalizeSegmentClientFields(companyId: string, campos: ClientFields | undefined): Promise<ClientFields | undefined> {
    if (!campos?.length) return undefined
    await dbConnect()
    const defs = (await CustomField.find({ companyId, entidade: "clientes", chave: { $in: campos.map((campo) => campo.chave) } })
        .select("chave rotulo tipo opcoes permissao arquivadoEm usos")
        .lean()) as FieldDef[]
    const byKey = new Map(defs.map((def) => [def.chave, def]))
    const result: ClientFields = []
    for (const campo of campos) {
        const def = byKey.get(campo.chave)
        if (!def) throw invalid("Campo do cliente não encontrado: atualize os filtros do segmento.")
        if (!isListType(def.tipo)) throw invalid(`${def.rotulo}: só campos de lista podem filtrar o público.`)
        if (def.permissao) throw invalid(`${def.rotulo}: este campo não pode ser usado no público da campanha.`)
        const stored = eligible(def) ? null : await storedOptions(companyId, def.chave)
        const options = new Map((def.opcoes ?? []).map((option) => [normalizeText(option), option]))
        const valores = campo.valores.map((value) => {
            const option = options.get(normalizeText(value))
            if (!option) throw invalid(`${def.rotulo}: "${value}" não é uma opção do campo.`)
            if (stored && !stored.has(normalizeText(value))) throw invalid(`${def.rotulo}: este campo não está disponível como filtro do público. Tire-o dos filtros ou ligue "Filtro na lista" em Configurações › Ficha do cliente.`)
            return option
        })
        result.push({ chave: campo.chave, valores: [...new Set(valores)] })
    }
    return result
}

/**
 * Segmento vindo do formulário, da API ou do MCP (prévia, lista do público, demanda prevista, criar e editar): os
 * campos do cliente passam pela mesma validação de gravar antes de qualquer consulta, para o payload não filtrar
 * por campo que não pode segmentar (texto, permissão própria) e o cálculo usar a grafia gravada. Segmentos
 * relidos do banco (aprovação, públicos prontos gravados) não passam por aqui: já foram validados ao gravar.
 */
export async function withValidClientFields<T extends { filtros: SegmentInput["filtros"] }>(companyId: string, segment: T): Promise<T> {
    if (!segment.filtros.camposCliente?.length) return segment
    return { ...segment, filtros: { ...segment.filtros, camposCliente: await normalizeSegmentClientFields(companyId, segment.filtros.camposCliente) } }
}

/**
 * Por chave do campo, os clientes da empresa com alguma das opções. A opção pode ter mudado só de grafia na definição
 * sem regravar clientes nem segmentos, então a prévia (grafia atual) e a aprovação (grafia gravada) precisam achar os
 * mesmos clientes. A equivalência é a MESMA que identifica as opções na definição (`normalizeText`: sem acento e sem
 * caixa — nada além disso, ex.: "Straße" ≠ "Strasse"). Uma leitura por campo filtrado traz o valor do campo de cada
 * cliente que o tem preenchido, e a correspondência é decidida sobre esses mesmos registros — sem um inventário de
 * grafias lido antes, que deixaria de fora um cliente salvo com outra grafia entre as duas leituras.
 *
 * A leitura fica na base autorizada (`baseFilter`: empresa, filiais e carteira do escopo). Os campos são lidos um de
 * cada vez e os valores brutos são descartados assim que a correspondência é calculada; só os conjuntos de ids ficam.
 * `precomputed` (`precomputeClientFieldMatches`) traz as correspondências já calculadas para vários segmentos.
 */
export async function clientFieldMatches(campos: ClientFields, baseFilter: Record<string, unknown>, precomputed?: ReadonlyMap<string, Set<string>>): Promise<Map<string, Set<string>>> {
    const result = new Map<string, Set<string>>()
    for (const campo of campos) {
        const ready = precomputed?.get(clientFieldCriterionKey(campo))
        result.set(campo.chave, ready ?? matchValues(await loadClientFieldValues(baseFilter, campo.chave), campo.valores))
    }
    return result
}

/** Identidade do critério de um campo (chave + opções pela regra da definição), para reaproveitar a correspondência. */
export const clientFieldCriterionKey = (campo: { chave: string; valores: readonly string[] }) => [campo.chave, ...[...new Set(campo.valores.map(normalizeText))].sort()].join("\u0000")

/** Clientes cujo valor do campo equivale a alguma das opções (`normalizeText`; em lista múltipla, basta um item). */
function matchValues(values: ReadonlyMap<string, unknown>, valores: readonly string[]): Set<string> {
    const wanted = new Set(valores.map(normalizeText))
    const matches = (value: unknown) => typeof value === "string" && wanted.has(normalizeText(value))
    const found = new Set<string>()
    for (const [clientId, value] of values) if (Array.isArray(value) ? value.some(matches) : matches(value)) found.add(clientId)
    return found
}

/**
 * Vários segmentos de uma vez (cartões dos públicos prontos): agrupa os critérios por campo, lê cada campo UMA vez no
 * escopo, calcula as correspondências de todos os critérios que o usam e descarta os valores brutos antes de ler o
 * próximo campo. Devolve só os conjuntos de ids, por `clientFieldCriterionKey`.
 */
export async function precomputeClientFieldMatches(baseFilter: Record<string, unknown>, campos: readonly { chave: string; valores: string[] }[]): Promise<Map<string, Set<string>>> {
    const byField = new Map<string, Map<string, string[]>>()
    for (const campo of campos) {
        if (!campo.valores.length) continue
        const criteria = byField.get(campo.chave) ?? new Map<string, string[]>()
        criteria.set(clientFieldCriterionKey(campo), campo.valores)
        byField.set(campo.chave, criteria)
    }
    const result = new Map<string, Set<string>>()
    for (const [chave, criteria] of byField) {
        const values = await loadClientFieldValues(baseFilter, chave)
        for (const [key, valores] of criteria) result.set(key, matchValues(values, valores))
    }
    return result
}

/**
 * Valor do campo dos clientes da base autorizada (`baseFilter`: empresa, filiais e carteira do escopo —
 * `audienceBaseFilter`) que o têm preenchido; só esse caminho no `select`.
 */
export async function loadClientFieldValues(baseFilter: Record<string, unknown>, chave: string): Promise<Map<string, unknown>> {
    const path = `campos.${chave}`
    const rows = (await Client.find({ ...baseFilter, [path]: { $exists: true } })
        .select(path)
        .lean()) as Array<{ _id: unknown; campos?: Record<string, unknown> }>
    return new Map(rows.map((row) => [String(row._id), row.campos?.[chave]]))
}
