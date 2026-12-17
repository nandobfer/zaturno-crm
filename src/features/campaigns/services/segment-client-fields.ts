import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { CustomField, type ICustomField } from "@/lib/db/models/CustomField"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { normalizeText } from "@/lib/constants/ufs"
import { LIST_TYPES, type CustomFieldType } from "@/features/custom-fields/constants"
import { fieldFilterQuery } from "@/features/custom-fields/filters"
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

/**
 * Valida os campos do cliente antes de gravar (campanha e público pronto) e devolve as opções na grafia
 * da definição (sem acento/caixa vale). O campo precisa existir na empresa — ativo ou arquivado, para um
 * rascunho antigo continuar salvando (D2) —, ser de lista e não ter permissão própria.
 */
export async function normalizeSegmentClientFields(companyId: string, campos: ClientFields | undefined): Promise<ClientFields | undefined> {
    if (!campos?.length) return undefined
    await dbConnect()
    const defs = (await CustomField.find({ companyId, entidade: "clientes", chave: { $in: campos.map((campo) => campo.chave) } })
        .select("chave rotulo tipo opcoes permissao")
        .lean()) as Array<Pick<ICustomField, "chave" | "rotulo" | "tipo" | "opcoes" | "permissao">>
    const byKey = new Map(defs.map((def) => [def.chave, def]))
    return campos.map((campo) => {
        const def = byKey.get(campo.chave)
        if (!def) throw invalid("Campo do cliente não encontrado: atualize os filtros do segmento.")
        if (!isListType(def.tipo)) throw invalid(`${def.rotulo}: só campos de lista podem filtrar o público.`)
        if (def.permissao) throw invalid(`${def.rotulo}: este campo não pode ser usado no público da campanha.`)
        const options = new Map((def.opcoes ?? []).map((option) => [normalizeText(option), option]))
        const valores = campo.valores.map((value) => {
            const option = options.get(normalizeText(value))
            if (!option) throw invalid(`${def.rotulo}: "${value}" não é uma opção do campo.`)
            return option
        })
        return { chave: campo.chave, valores: [...new Set(valores)] }
    })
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

/** Por chave do campo, os clientes da empresa com alguma das opções (uma consulta por campo filtrado). */
export async function clientFieldMatches(companyId: string, campos: ClientFields): Promise<Map<string, Set<string>>> {
    const entries = await Promise.all(
        campos.map(async (campo) => {
            const found = (await Client.find({ companyId, ...fieldFilterQuery({ chave: campo.chave, tipo: "opcoes", valores: campo.valores }) })
                .select("_id")
                .lean()) as Array<{ _id: unknown }>
            return [campo.chave, new Set(found.map((client) => String(client._id)))] as const
        }),
    )
    return new Map(entries)
}
