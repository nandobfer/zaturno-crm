import { Types } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { isWithinScope, type ScopeResult } from "@nandobfer/perfix"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client, type IClient } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import type { ScopeName } from "@/lib/permissions/scopes"
import { listCompanyMembers } from "@/features/users/services/company-members"
import { normalizeDocument } from "@/features/clients/utils/document"
import { normalizePhone } from "@/features/clients/utils/phone"
import { countTotals, type ImportExecutionResult, type ImportValidationResult, type RawImportRow, type ValidatedImportRow } from "@/features/spreadsheet-import/types"
import { buildTemplateWorkbook, cellText, type TemplateColumn } from "@/features/spreadsheet-import/utils/spreadsheet"
import type { LeadStage } from "../constants"
import { DEFAULT_FUNNEL_BOARD, creatableColumns, type FunnelBoardDto } from "../board"
import { getFunnelBoard } from "./funnel-board-service"
import { publishLeadAssigned, publishLeadMoved, recordLeadEvent } from "./lead-access"
import { createLead } from "./lead-creation-service"
import { ensureUnidentifiedContact } from "./lead-manual-service"

/**
 * Importação de leads por planilha (padrão da importação de fretes do Smart Desk), com
 * `funnel.import`. Cada linha é um lead de CLIENTE (documento) ou TEMPORÁRIO (nome + celular).
 * - Nova: cria o lead na etapa informada (nome ou chave de uma coluna que permite criação no quadro da
 *   empresa; vazio = a coluna de entrada).
 * - Atualização: já há lead em andamento → atualiza só responsável e interesse; a etapa é mantida.
 * - Erro, com motivo: cliente inexistente/fora do escopo/opt-out, etapa inválida, responsável
 *   sem acesso, celular de cliente cadastrado, linha repetida.
 */

export const LEAD_TEMPLATE_COLUMNS: TemplateColumn[] = [
    { header: "Documento cliente", example: "11.222.333/0001-81", width: 22 },
    { header: "Nome", example: "(sem documento) Maria Souza", width: 28 },
    { header: "Celular", example: "(sem documento) (41) 99999-0000", width: 26 },
    { header: "Etapa", example: "Prospecção", width: 14 },
    /** Só para lead temporário; obrigatória quando a empresa possui filiais. */
    { header: "Filial código", example: "CWB" },
    { header: "Responsável e-mail", example: "vendedor@empresa.com.br", width: 28 },
    { header: "Interesse", example: "3", width: 10 },
]

export interface LeadImportRowData {
    tipo: "cliente" | "temporario"
    documento: string | null
    /** Razão social (cliente) ou nome informado (temporário). */
    nome: string
    celular: string | null
    etapa: LeadStage | null
    etapaTexto: string
    filialCodigo: string
    responsavelEmail: string | null
    interesse: number | null
    /** Etapa atual quando é atualização (a importação não muda a etapa). */
    etapaAtual: string | null
}

interface ResolvedRow extends ValidatedImportRow<LeadImportRowData> {
    clientId?: string | null
    contactId?: string | null
    filialId?: string | null
    responsavelId?: string | null
    existing?: ILead | null
}

export function leadImportTemplate(): Uint8Array {
    return buildTemplateWorkbook(LEAD_TEMPLATE_COLUMNS, "Leads")
}

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/[\s_-]+/g, " ")
/** Etapa da planilha pelo nome da coluna ou pela chave, só entre as colunas que permitem criação no quadro da empresa. */
export function parseStage(text: string, board: FunnelBoardDto = DEFAULT_FUNNEL_BOARD): LeadStage | null | "invalida" {
    if (!text.trim()) return null
    const byText = new Map<string, LeadStage>(creatableColumns(board).flatMap((column) => [[plain(column.nome), column.key], [plain(column.key), column.key]]))
    return byText.get(plain(text)) ?? "invalida"
}

/** Etapa da linha sem etapa: a coluna de entrada, se aceitar criação; senão, a primeira que aceita. */
export function defaultImportStage(board: FunnelBoardDto): LeadStage {
    const creatable = creatableColumns(board)
    return creatable.find((column) => column.key === board.automacoes.entrada)?.key ?? creatable[0]?.key ?? board.automacoes.entrada
}

const creatableNames = (board: FunnelBoardDto) => creatableColumns(board).map((column) => column.nome).join(", ")

function readRow(row: RawImportRow, board: FunnelBoardDto): LeadImportRowData & { etapaInvalida: boolean; interesseInvalido: boolean; celularValido: boolean } {
    const rawDocument = row.documento_cliente
    const docText = typeof rawDocument === "number" ? String(rawDocument) : cellText(row, "documento_cliente")
    const celularRaw = cellText(row, "celular")
    const phone = celularRaw ? normalizePhone(celularRaw) : null
    const etapaTexto = cellText(row, "etapa")
    const stage = parseStage(etapaTexto, board)
    const interesseText = cellText(row, "interesse")
    const interesse = interesseText === "" ? null : Number(interesseText.replace(",", "."))
    return {
        tipo: docText ? "cliente" : "temporario",
        documento: docText ? (normalizeDocument(typeof rawDocument === "number" ? rawDocument : docText) ?? docText) : null,
        nome: cellText(row, "nome"),
        celular: phone?.e164 ?? (celularRaw || null),
        celularValido: Boolean(phone?.e164),
        etapa: stage === "invalida" ? null : stage,
        etapaInvalida: stage === "invalida",
        etapaTexto,
        filialCodigo: cellText(row, "filial_codigo").toUpperCase(),
        responsavelEmail: cellText(row, "responsavel_e_mail").toLowerCase() || null,
        interesse: interesse !== null && Number.isInteger(interesse) && interesse >= 0 && interesse <= 5 ? interesse : null,
        interesseInvalido: interesse !== null && !(Number.isInteger(interesse) && interesse >= 0 && interesse <= 5),
        etapaAtual: null,
    }
}

interface ValidationContext {
    branches: Map<string, string>
    hasBranches: boolean
    members: Map<string, string>
    clients: Map<string, IClient>
    clientScope: ScopeResult<ScopeName>
    funnelScope: ScopeResult<ScopeName>
    ownerOfPhone: Map<string, string>
    unidentified: Map<string, IContact>
    openByClient: Map<string, ILead>
    openByContact: Map<string, ILead>
    canAssign: boolean
    me: string
    board: FunnelBoardDto
}

async function loadContext(ctx: CompanyContext, raws: ReturnType<typeof readRow>[], board: FunnelBoardDto): Promise<ValidationContext> {
    const documentos = [...new Set(raws.map((row) => row.documento).filter((doc): doc is string => Boolean(doc && normalizeDocument(doc))))]
    const celulares = [...new Set(raws.filter((row) => row.tipo === "temporario" && row.celularValido).map((row) => row.celular!))]
    const [branches, members, clients, clientScope, funnelScope, phoneContacts] = await Promise.all([
        Branch.find({ companyId: ctx.companyId, ativa: true }).select("_id codigo").lean(),
        listCompanyMembers(ctx.companyId),
        documentos.length ? Client.find({ companyId: ctx.companyId, documento: { $in: documentos } }).lean() : [],
        ctx.scope("clients.view"),
        ctx.scope("funnel.view"),
        celulares.length ? Contact.find({ companyId: ctx.companyId, celular: { $in: celulares } }).lean() : [],
    ])
    const clientIds = (clients as IClient[]).map((client) => client._id)
    const unidentified = (phoneContacts as IContact[]).filter((contact) => !contact.clientId)
    const open = await Lead.find({
        companyId: ctx.companyId,
        ...OPEN_LEAD_FILTER,
        $or: [{ clientId: { $in: clientIds } }, { clientId: null, contactId: { $in: unidentified.map((contact) => contact._id) } }],
    }).lean()
    const ownerIds = (phoneContacts as IContact[]).map((c) => c.clientId).filter((id): id is Types.ObjectId => Boolean(id))
    const ownerClients = await Client.find({ companyId: ctx.companyId, _id: { $in: ownerIds } })
        .select("_id razaoSocial")
        .lean()
    const ownerName = new Map(ownerClients.map((client) => [String(client._id), client.razaoSocial]))
    return {
        branches: new Map(branches.map((branch) => [branch.codigo, String(branch._id)])),
        hasBranches: branches.length > 0,
        members: new Map(members.map((member) => [member.email.toLowerCase(), member.id])),
        // Buscados pelo documento: todos têm um.
        clients: new Map((clients as IClient[]).map((client) => [client.documento!, client])),
        clientScope,
        funnelScope,
        ownerOfPhone: new Map((phoneContacts as IContact[]).filter((c) => c.clientId).map((c) => [c.celular!, ownerName.get(String(c.clientId)) ?? "cliente cadastrado"])),
        unidentified: new Map(unidentified.map((contact) => [contact.celular!, contact])),
        openByClient: new Map((open as ILead[]).filter((lead) => lead.clientId).map((lead) => [String(lead.clientId), lead])),
        openByContact: new Map((open as ILead[]).filter((lead) => !lead.clientId && lead.contactId).map((lead) => [String(lead.contactId), lead])),
        canAssign: ctx.can("funnel.assign"),
        me: ctx.auth.userId,
        board,
    }
}

function classify(raws: ReturnType<typeof readRow>[], vc: ValidationContext): ResolvedRow[] {
    const seen = new Set<string>()
    return raws.map((raw, index) => {
        const { etapaInvalida, interesseInvalido, celularValido, ...dados } = raw
        const linha = index + 2
        const erro = (motivo: string): ResolvedRow => ({ linha, status: "erro", motivo, dados })

        if (etapaInvalida) return erro(`Etapa "${dados.etapaTexto}" inválida: use ${creatableNames(vc.board)}`)
        if (interesseInvalido) return erro("Interesse deve ser um número inteiro de 0 a 5")
        let responsavelId: string | null = null
        if (dados.responsavelEmail) {
            responsavelId = vc.members.get(dados.responsavelEmail) ?? null
            if (!responsavelId) return erro(`Responsável "${dados.responsavelEmail}" não tem acesso a esta empresa`)
            if (responsavelId !== vc.me && !vc.canAssign) return erro("Você não tem permissão para atribuir leads a outra pessoa")
        }

        if (dados.tipo === "cliente") {
            if (!dados.documento || !normalizeDocument(dados.documento)) return erro("Documento (CNPJ/CPF) do cliente inválido")
            const client = vc.clients.get(dados.documento)
            const clientFilial = client?.filialId ? String(client.filialId) : null
            if (!client || !isWithinScope(vc.clientScope, { filial: clientFilial, carteira: client.vendedorId ? String(client.vendedorId) : null })) {
                return erro("Cliente não encontrado nesta empresa (ou fora do seu escopo)")
            }
            if (client.optOut) return erro("Cliente em opt-out não volta ao funil")
            const key = `cliente:${dados.documento}`
            if (seen.has(key)) return erro("Cliente repetido na planilha")
            const existing = vc.openByClient.get(String(client._id)) ?? null
            const finalOwner = responsavelId ?? (existing ? (existing.responsavelId ? String(existing.responsavelId) : null) : client.vendedorId ? String(client.vendedorId) : null)
            if (!isWithinScope(vc.funnelScope, { filial: clientFilial, carteira: finalOwner })) return erro("Filial ou responsável fora do seu escopo")
            seen.add(key)
            const withName = { ...dados, nome: client.razaoSocial, etapaAtual: existing?.etapa ?? null }
            return { linha, status: existing ? "atualizacao" : "nova", dados: withName, clientId: String(client._id), filialId: clientFilial, responsavelId: finalOwner, existing }
        }

        if (dados.nome.length < 2) return erro("Sem documento: informe o nome (ao menos 2 caracteres) para o lead temporário")
        if (!dados.celular) return erro("Sem documento: informe o celular para o lead temporário")
        if (!celularValido) return erro("Celular inválido: informe DDD e número")
        const owner = vc.ownerOfPhone.get(dados.celular)
        if (owner) return erro(`Celular já é do cliente ${owner}: informe o documento do cliente`)
        const key = `celular:${dados.celular}`
        if (seen.has(key)) return erro("Celular repetido na planilha")
        let filialId: string | null = null
        if (!vc.hasBranches) {
            if (dados.filialCodigo) return erro("Esta empresa não possui filiais: deixe o código da filial vazio")
        } else {
            if (!dados.filialCodigo) return erro("Código da filial obrigatório para lead temporário")
            filialId = vc.branches.get(dados.filialCodigo) ?? null
            if (!filialId) return erro(`Filial "${dados.filialCodigo}" inexistente ou inativa na empresa`)
        }
        const contact = vc.unidentified.get(dados.celular)
        if (contact?.optOutEm) return erro("Este contato pediu para não receber mensagens (opt-out)")
        const existing = contact ? (vc.openByContact.get(String(contact._id)) ?? null) : null
        const finalOwner = responsavelId ?? (existing?.responsavelId ? String(existing.responsavelId) : null)
        const finalFilial = existing ? (existing.filialId ? String(existing.filialId) : null) : filialId
        if (!isWithinScope(vc.funnelScope, { filial: finalFilial, carteira: finalOwner })) return erro("Filial ou responsável fora do seu escopo")
        seen.add(key)
        return {
            linha,
            status: existing ? "atualizacao" : "nova",
            dados: { ...dados, etapaAtual: existing?.etapa ?? null },
            contactId: contact ? String(contact._id) : null,
            filialId: finalFilial,
            responsavelId: finalOwner,
            existing,
        }
    })
}

async function validateRows(ctx: CompanyContext, rows: RawImportRow[]): Promise<ResolvedRow[]> {
    await dbConnect()
    const board = await getFunnelBoard(ctx.companyId)
    const raws = rows.map((row) => readRow(row, board))
    return classify(raws, await loadContext(ctx, raws, board))
}

export async function validateLeadImport(ctx: CompanyContext, rows: RawImportRow[]): Promise<ImportValidationResult<LeadImportRowData>> {
    const resolved = await validateRows(ctx, rows)
    const output = resolved.map(({ linha, status, motivo, dados }) => ({ linha, status, ...(motivo ? { motivo } : {}), dados }))
    return { rows: output, totais: countTotals(output) }
}

/** Atualização: só responsável e interesse (a etapa nunca muda pela importação). */
async function updateExisting(ctx: CompanyContext, row: ResolvedRow): Promise<boolean> {
    const lead = row.existing!
    const $set: Record<string, unknown> = {}
    const before = lead.responsavelId ? String(lead.responsavelId) : null
    const assigneeChanged = Boolean(row.dados.responsavelEmail) && before !== row.responsavelId
    if (assigneeChanged) {
        $set.responsavelId = row.responsavelId ? new Types.ObjectId(row.responsavelId) : null
        $set.ultimaAtribuicaoEm = new Date()
    }
    const interestChanged = row.dados.interesse !== null && row.dados.interesse !== lead.interesse
    if (interestChanged) $set.interesse = row.dados.interesse
    if (!assigneeChanged && !interestChanged) return false
    await Lead.updateOne({ _id: lead._id, companyId: ctx.companyId }, { $set, _auditContext: createAuditContext(ctx.auth.authId) })
    if (assigneeChanged) {
        await recordLeadEvent({ companyId: ctx.companyId, leadId: lead._id, tipo: "responsavel", de: before, para: row.responsavelId ?? null, caminho: "importacao", userId: ctx.auth.userId })
        await publishLeadAssigned(lead, row.responsavelId ?? null)
    }
    if (interestChanged) {
        await recordLeadEvent({ companyId: ctx.companyId, leadId: lead._id, tipo: "interesse", de: String(lead.interesse), para: String(row.dados.interesse), caminho: "importacao", userId: ctx.auth.userId })
        await publishLeadMoved(lead)
    }
    return true
}

async function createFromRow(ctx: CompanyContext, row: ResolvedRow, board: FunnelBoardDto): Promise<boolean> {
    const base = {
        companyId: ctx.companyId,
        etapa: row.dados.etapa ?? defaultImportStage(board),
        responsavelId: row.responsavelId ?? null,
        interesse: row.dados.interesse ?? 0,
        origem: "importacao" as const,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
    }
    if (row.dados.tipo === "cliente") {
        return (await createLead({ ...base, clientId: row.clientId!, filialId: row.filialId ?? null })).created
    }
    const contact = await ensureUnidentifiedContact(ctx, { nome: row.dados.nome, celular: row.dados.celular!, filialId: row.filialId ?? null, origem: "importacao" })
    return (await createLead({ ...base, contactId: contact._id, filialId: contact.filialId ? String(contact.filialId) : (row.filialId ?? null) })).created
}

export async function importLeads(ctx: CompanyContext, rows: RawImportRow[], arquivoNome?: string): Promise<ImportExecutionResult> {
    const resolved = await validateRows(ctx, rows)
    const board = await getFunnelBoard(ctx.companyId)
    const erros = resolved.filter((row) => row.status === "erro").map((row) => ({ linha: row.linha, motivo: row.motivo ?? "Linha inválida" }))
    let criadas = 0
    let atualizadas = 0
    for (const row of resolved) {
        if (row.status === "erro") continue
        try {
            if (row.status === "atualizacao") {
                if (await updateExisting(ctx, row)) atualizadas += 1
            } else if (await createFromRow(ctx, row, board)) {
                criadas += 1
            } else {
                erros.push({ linha: row.linha, motivo: "Já estava no funil" })
            }
        } catch (error) {
            erros.push({ linha: row.linha, motivo: error instanceof Error ? error.message : "Falha ao gravar a linha" })
        }
    }
    const result: ImportExecutionResult = { criadas, atualizadas, recusadas: erros.length, erros }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ImportacaoLeads",
        entidadeId: arquivoNome ?? "planilha",
        acao: "IMPORTAR",
        depois: { arquivoNome: arquivoNome ?? null, criadas, atualizadas, recusadas: result.recusadas },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ criadas, atualizadas, recusadas: result.recusadas }, "[funil] Importação de leads concluída")
    return result
}
