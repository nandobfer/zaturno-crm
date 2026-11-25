import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import type { CompanyContext } from "@/lib/auth/context"
import { clientScopeFilter } from "@/features/clients/services/client-access"
import { countTotals, type ImportValidationResult, type RawImportRow } from "@/features/spreadsheet-import/types"
import { buildTemplateWorkbook } from "@/features/spreadsheet-import/utils/spreadsheet"
import { AUDIENCE_LIST_HEADERS } from "../constants"
import type { AudienceListPreviewDto, AudienceListRowData } from "../types"
import { AUDIENCE_LIST_STATUS_LABEL, classifyAudienceList, documentFromRow } from "../utils/audience-list"
import { scopedFiliais } from "./audience-service"

/**
 * Prévia da lista de clientes importada por planilha (CNPJ/CPF): cada linha vira encontrado, não
 * encontrado, fora da sua carteira/filial, repetido ou documento inválido. Nada é gravado aqui — a lista
 * (só os encontrados) entra no segmento e é salva com a campanha.
 */
export async function previewAudienceList(ctx: CompanyContext, linhas: ReadonlyArray<{ linha: number; documento: string }>): Promise<AudienceListPreviewDto> {
    await dbConnect()
    const documentos = [...new Set(linhas.map((row) => row.documento.replace(/\D/g, "")).filter((doc) => doc.length === 11 || doc.length === 14))]
    const [company, inScope] = await Promise.all([
        Client.find({ companyId: ctx.companyId, documento: { $in: documentos } }).select("_id documento razaoSocial").lean(),
        scopedIds(ctx, documentos),
    ])
    return classifyAudienceList(
        linhas,
        // Buscados pelo documento: todos têm um.
        new Map(company.map((client) => [client.documento!, { id: String(client._id), razaoSocial: client.razaoSocial }])),
        inScope,
    )
}

/** Validação da planilha (padrão da importação: cada linha classificada, só as encontradas entram). */
export async function validateAudienceList(ctx: CompanyContext, rows: readonly RawImportRow[]): Promise<ImportValidationResult<AudienceListRowData>> {
    // A primeira linha de dados da planilha é a 2 (a 1 é o cabeçalho).
    const preview = await previewAudienceList(ctx, rows.map((row, index) => ({ linha: index + 2, documento: documentFromRow(row) })))
    const validated = preview.linhas.map((row) => ({
        linha: row.linha,
        status: row.status === "encontrado" ? ("nova" as const) : ("erro" as const),
        ...(row.status === "encontrado" ? {} : { motivo: AUDIENCE_LIST_STATUS_LABEL[row.status] }),
        dados: { documento: row.documento, clientId: row.status === "encontrado" ? (row.cliente?.id ?? null) : null, razaoSocial: row.cliente?.razaoSocial ?? null, situacao: row.status },
    }))
    return { rows: validated, totais: countTotals(validated) }
}

/** Modelo da lista: uma coluna de CNPJ/CPF (com ou sem máscara) e o nome, só para conferência. */
export function audienceListTemplate(): Uint8Array {
    return buildTemplateWorkbook([
        { header: AUDIENCE_LIST_HEADERS.documento, width: 22 },
        { header: AUDIENCE_LIST_HEADERS.cliente, width: 40 },
    ])
}

/** Clientes que o usuário alcança: filiais do escopo de campanhas e, com `clients.view`, a sua carteira. */
async function scopedIds(ctx: CompanyContext, documentos: string[]): Promise<Set<string>> {
    const filiais = await scopedFiliais(ctx)
    const filter: Record<string, unknown> = { companyId: ctx.companyId, documento: { $in: documentos } }
    if (filiais) filter.filialId = { $in: filiais.map((id) => new Types.ObjectId(id)) }
    const and: Record<string, unknown>[] = [filter]
    if (ctx.can("clients.view")) and.push(await clientScopeFilter(ctx))
    const clients = await Client.find({ $and: and }).select("_id").lean()
    return new Set(clients.map((client) => String(client._id)))
}
