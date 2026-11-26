import * as XLSX from "xlsx"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client, type IClient } from "@/lib/db/models/Client"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { getEntitySource, getSyncState } from "@/features/data-sources/services/data-source-service"
import { formatCustomFieldValue } from "@/features/custom-fields/utils/format"
import { getVisibleCustomFields } from "@/features/custom-fields/services/custom-field-service"
import type { CustomFieldValues } from "@/features/custom-fields/types"
import { IMPORTANCE_LABELS } from "@/features/client-importance/constants"
import { AUDIENCE_LIST_HEADERS, AUDIENCE_LIST_MAX } from "@/features/campaigns/constants"
import { CLIENT_EXPORT_MAX, type ClientExportInput } from "../schemas"
import { PURCHASE_STATUS_LABELS } from "../constants"
import { formatDocument } from "../utils/document"
import { formatPhone } from "../utils/phone"
import { clientSellerLabel } from "../utils/client-bolsao"
import { formatDay } from "../components/source-panels/panel-format"
import { clientScopeFilter, companyHasBranches } from "./client-access"
import { buildClientListFilter, nameMaps, toListItem } from "./client-service"

/**
 * Exportar a lista de clientes (`clients.export`): os marcados ou todos os do filtro,
 * sempre no escopo de quem exporta. "Planilha completa" = cadastro inteiro (campos personalizados só
 * os que a pessoa vê); "Lista para campanha" = o modelo da lista importada do assistente de campanha
 * (sobe sem ajuste). Auditada (`EXPORTAR`).
 */

const CHUNK = 500

export async function exportClients(ctx: CompanyContext, input: ClientExportInput): Promise<{ bytes: Uint8Array; total: number }> {
    await dbConnect()
    const { selecao } = input
    // Marcados: só os que ainda estão no escopo de quem exporta (id fora dele é ignorado).
    const listFilter = selecao.tipo === "filtro" ? await buildClientListFilter(ctx, selecao.filtros) : null
    const filter = selecao.tipo === "filtro" ? listFilter!.filter : { $and: [await clientScopeFilter(ctx), { _id: { $in: selecao.ids.map((id) => new Types.ObjectId(id)) } }] }

    const campanha = input.formato === "campanha"
    const max = campanha ? AUDIENCE_LIST_MAX : CLIENT_EXPORT_MAX
    const total = await Client.countDocuments(filter)
    if (total === 0) throw new DomainError(409, "Nenhum cliente para exportar com esses filtros", "EXPORT_EMPTY")
    if (total > max) {
        const limite = max.toLocaleString("pt-BR")
        throw new DomainError(
            409,
            campanha ? `A lista para campanha aceita até ${limite} clientes. Refine os filtros e tente de novo.` : `A exportação aceita até ${limite} clientes. Refine os filtros e tente de novo.`,
            "EXPORT_TOO_LARGE",
            { total, limite: max },
        )
    }

    const query = Client.find(filter).sort({ razaoSocial: 1, _id: 1 })
    const clients = (campanha ? await query.select("_id documento razaoSocial").lean() : await query.lean()) as IClient[]
    const sheet = campanha ? campaignSheet(clients) : await fullSheet(ctx, clients, listFilter)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, campanha ? "Lista" : "Clientes")
    const bytes = new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer)

    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Cliente",
        entidadeId: "exportacao",
        acao: "EXPORTAR",
        depois: { formato: input.formato, total: clients.length, selecao: input.selecao.tipo },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ formato: input.formato, total: clients.length }, "[clients] Clientes exportados")
    return { bytes, total: clients.length }
}

/** Lista no formato da campanha; cliente sem CNPJ/CPF sai com o documento vazio (ZC-43). */
function campaignSheet(clients: readonly IClient[]): XLSX.WorkSheet {
    const sheet = XLSX.utils.aoa_to_sheet([[AUDIENCE_LIST_HEADERS.documento, AUDIENCE_LIST_HEADERS.cliente], ...clients.map((client) => [formatDocument(client.documento), client.razaoSocial])])
    sheet["!cols"] = [{ wch: 22 }, { wch: 48 }]
    return sheet
}

async function fullSheet(ctx: CompanyContext, clients: IClient[], listFilter: Awaited<ReturnType<typeof buildClientListFilter>> | null): Promise<XLSX.WorkSheet> {
    const [hasBranches, source, fields] = await Promise.all([
        companyHasBranches(ctx.companyId),
        getEntitySource(ctx.companyId, "clientes"),
        listFilter ? listFilter.fields : getVisibleCustomFields(ctx, "clientes"),
    ])
    // Última compra e situação só com a fonte já sincronizada (como a coluna da lista).
    const purchases = source ? Boolean((await getSyncState(source.id, "clientes"))?.sincronizadoEm) : false

    const header = [
        "CNPJ/CPF",
        "Tipo",
        "Razão social",
        "Nome fantasia",
        "E-mail",
        "Logradouro",
        "Complemento",
        "Bairro",
        "CEP",
        "Cidade",
        "UF",
        ...(hasBranches ? ["Filial"] : []),
        "Vendedor",
        "Contato principal",
        "Celular do contato",
        "Telefone fixo do contato",
        "Opt-out",
        ...(purchases ? ["Última compra", "Situação de compra"] : []),
        "Importância",
        ...fields.map((def) => def.rotulo),
    ]
    const body: string[][] = []
    for (let start = 0; start < clients.length; start += CHUNK) {
        const chunk = clients.slice(start, start + CHUNK)
        const maps = await nameMaps(ctx.companyId, chunk, listFilter?.purchase, listFilter?.profile, listFilter?.classificador)
        for (const client of chunk) {
            const item = toListItem(client, maps)
            const contato = item.contatoPrincipal
            const stored = (client.campos ?? {}) as CustomFieldValues
            body.push([
                formatDocument(item.documento),
                item.tipoPessoa === "pf" ? "PF" : "PJ",
                item.razaoSocial,
                item.nomeFantasia ?? "",
                client.email ?? "",
                client.endereco?.logradouro ?? "",
                client.endereco?.complemento ?? "",
                client.endereco?.bairro ?? "",
                client.endereco?.cep ?? "",
                item.cidade,
                item.uf,
                ...(hasBranches ? [item.filialNome ?? ""] : []),
                clientSellerLabel(item),
                contato?.nome ?? "",
                contato?.celular ? formatPhone(contato.celular) : "",
                contato?.telefone ? formatPhone(contato.telefone) : "",
                item.optOut ? "Sim" : "Não",
                ...(purchases ? [item.ultimaCompraEm ? formatDay(item.ultimaCompraEm) : "", PURCHASE_STATUS_LABELS[item.situacaoCompra.status]] : []),
                IMPORTANCE_LABELS[item.importancia.nivel],
                ...fields.map((def) => formatCustomFieldValue(def, stored[def.chave]) ?? ""),
            ])
        }
    }
    const sheet = XLSX.utils.aoa_to_sheet([header, ...body])
    sheet["!cols"] = header.map((label) => ({ wch: label === "Razão social" ? 48 : Math.max(14, label.length + 2) }))
    return sheet
}
