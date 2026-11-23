import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { FunnelColumn, type IFunnelColumn } from "@/lib/db/models/FunnelColumn"
import { FunnelLayout, type IFunnelLayout } from "@/lib/db/models/FunnelLayout"
import { Lead } from "@/lib/db/models/Lead"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { loggerFor } from "@/lib/logger"
import { companyBranchChannel, publishCompanyEvent } from "@/lib/pusher/channels"
import {
    AUTOMATION_KEYS,
    AUTOMATION_LABEL,
    MAX_FUNNEL_COLUMNS,
    automationOrderIssue,
    DEFAULT_FUNNEL_AUTOMATIONS,
    DEFAULT_FUNNEL_COLUMNS,
    DEFAULT_FUNNEL_ORDER,
    columnOf,
    columnUsage,
    creatableColumns,
    kanbanColumns,
    labelOf,
    newColumnKey,
    normalizeLayout,
    placeColumnAfter,
    type FunnelAutomations,
    type FunnelBoardDto,
    type FunnelColumnDto,
} from "../board"
import type { AutomationsInput, CreateColumnInput, UpdateColumnInput } from "../board-schemas"
import { FUNNEL_COLUMNS_EVENT } from "../constants"

/**
 * Quadro do funil de cada empresa (ZC-29, modelo do quadro de tarefas do Opex — `server/columns.ts`):
 * colunas em `funnel_columns`, ordem e automações em `funnel_layouts`. O quadro de fábrica é semeado na
 * primeira leitura da empresa (`ensureFunnelBoard`). Toda mutação é auditada (`ColunaFunil`,
 * `AutomacoesFunil`) e publica `funnel-columns-updated` (payload vazio) para as telas abertas refazerem.
 */

const COLUMN_AUDIT_ENTITY = "ColunaFunil"
const AUTOMATIONS_AUDIT_ENTITY = "AutomacoesFunil"

const columnNotFound = () => new DomainError(404, "Coluna não encontrada no funil desta empresa.", "COLUMN_NOT_FOUND")

const toColumnDto = (column: Pick<IFunnelColumn, keyof FunnelColumnDto>): FunnelColumnDto => ({
    key: column.key,
    nome: column.nome,
    cor: column.cor,
    icone: column.icone,
    descricao: column.descricao ?? "",
    tipo: column.tipo,
    permiteCriacao: Boolean(column.permiteCriacao),
    cancelaCotacoes: Boolean(column.cancelaCotacoes),
    exigeJustificativa: Boolean(column.exigeJustificativa),
})

const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000

/** Semeia o quadro de fábrica se a empresa ainda não tem quadro (idempotente e seguro em corrida). */
export async function ensureFunnelBoard(companyId: string): Promise<void> {
    await dbConnect()
    if (await FunnelLayout.exists({ companyId })) return
    const company = new Types.ObjectId(companyId)
    if (!(await FunnelColumn.exists({ companyId }))) {
        try {
            await FunnelColumn.insertMany(DEFAULT_FUNNEL_COLUMNS.map((column) => ({ ...column, companyId: company })), { ordered: false })
        } catch (error) {
            // Duas leituras ao mesmo tempo: a outra já semeou (índice único `{ companyId, key }`).
            if (!isDuplicate(error) && !(error as { writeErrors?: unknown[] }).writeErrors) throw error
        }
    }
    await FunnelLayout.updateOne({ companyId: company }, { $setOnInsert: { ordem: [...DEFAULT_FUNNEL_ORDER], automacoes: { ...DEFAULT_FUNNEL_AUTOMATIONS } } }, { upsert: true }).catch((error: unknown) => {
        if (!isDuplicate(error)) throw error
    })
}

async function readBoard(companyId: string): Promise<{ board: FunnelBoardDto; layout: IFunnelLayout }> {
    await ensureFunnelBoard(companyId)
    const [columns, layout] = await Promise.all([FunnelColumn.find({ companyId }).sort({ createdAt: 1, _id: 1 }).lean(), FunnelLayout.findOne({ companyId }).lean()])
    const colunas = (columns as IFunnelColumn[]).map(toColumnDto)
    const stored = layout as IFunnelLayout
    const kanbanKeys = colunas.filter((column) => column.tipo === "andamento" || column.tipo === "venda").map((column) => column.key)
    const automacoes: FunnelAutomations = {
        entrada: stored.automacoes?.entrada ?? DEFAULT_FUNNEL_AUTOMATIONS.entrada,
        resposta: stored.automacoes?.resposta ?? null,
        primeiraCotacao: stored.automacoes?.primeiraCotacao ?? null,
    }
    return { board: { colunas, ordem: normalizeLayout(stored.ordem ?? [], kanbanKeys), automacoes }, layout: stored }
}

/**
 * Cache do quadro por empresa, VALIDADO pela versão gravada em `funnel_layouts.versao`: o quadro é lido em
 * toda mensagem recebida, em cada destinatário do disparo, nos alertas e no dashboard. Cada leitura faz uma
 * consulta barata (só a versão) e relê colunas e layout apenas quando a versão mudou. Toda mutação sobe a
 * versão depois de gravar, então nenhuma instância do servidor (Vercel tem várias) devolve nem valida contra
 * um quadro antigo — sem janela de atraso.
 */
const boardCache = new Map<string, { board: FunnelBoardDto; versao: number }>()

export function clearFunnelBoardCache(companyId?: string): void {
    if (companyId) boardCache.delete(companyId)
    else boardCache.clear()
}

async function storedVersion(companyId: string): Promise<number | null> {
    const layout = (await FunnelLayout.findOne({ companyId }).select("versao").lean()) as Pick<IFunnelLayout, "versao"> | null
    return layout ? (layout.versao ?? 0) : null
}

/** Quadro da empresa (colunas, ordem do kanban e automações). Fonte única das etapas do funil. */
export async function getFunnelBoard(companyId: string): Promise<FunnelBoardDto> {
    await dbConnect()
    // A versão é lida ANTES do quadro: uma mutação no meio deixa o cache com a versão velha, e a próxima leitura relê.
    const versao = await storedVersion(companyId)
    const cached = boardCache.get(companyId)
    if (cached && versao !== null && cached.versao === versao) return cached.board
    const { board } = await readBoard(companyId)
    boardCache.set(companyId, { board, versao: versao ?? 0 })
    return board
}

/** Sobe a versão do quadro (depois de gravar): invalida o cache de todas as instâncias. */
async function bumpVersion(companyId: string): Promise<void> {
    await FunnelLayout.updateOne({ companyId }, { $inc: { versao: 1 } })
}

/**
 * Fecha uma mutação: sobe a versão (invalida o cache de todas as instâncias) ANTES de publicar o evento —
 * o GET que o evento dispara, em qualquer instância, já encontra a versão nova — e devolve o quadro relido.
 */
async function publishBoardChange(ctx: CompanyContext): Promise<FunnelBoardDto> {
    await bumpVersion(ctx.companyId)
    clearFunnelBoardCache(ctx.companyId)
    await notify(ctx)
    return getFunnelBoard(ctx.companyId)
}

/** Ordem das automações no kanban (a automação só avança): 409 `AUTOMATION_ORDER` com a explicação. */
function assertAutomationOrder(board: FunnelBoardDto): void {
    const issue = automationOrderIssue(board)
    if (issue) throw new DomainError(409, `${issue} Do contrário, a automação nunca moveria os leads.`, "AUTOMATION_ORDER")
}

/** Etapa existente no quadro; senão 400 `COLUMN_NOT_FOUND` (mesmo erro na API, no lote e no MCP). */
export function assertStage(board: FunnelBoardDto, key: string): FunnelColumnDto {
    const column = columnOf(board, key)
    if (!column) throw new DomainError(400, `A etapa "${key}" não existe no funil desta empresa.`, "COLUMN_NOT_FOUND")
    return column
}

/** Coluna em que o lead pode nascer (botão "+" e importação); senão 400 `COLUMN_NOT_CREATABLE`. */
export function assertCreatableStage(board: FunnelBoardDto, key: string): FunnelColumnDto {
    const column = assertStage(board, key)
    if (column.tipo !== "andamento" || !column.permiteCriacao) {
        const allowed = creatableColumns(board).map((item) => item.nome)
        throw new DomainError(400, `Leads não podem ser criados em ${column.nome}.${allowed.length ? ` Use ${allowed.join(", ")}.` : ""}`, "COLUMN_NOT_CREATABLE")
    }
    return column
}

async function notify(ctx: CompanyContext): Promise<void> {
    const branches = await Branch.find({ companyId: ctx.companyId }).select("_id").lean()
    await publishCompanyEvent({
        companyId: ctx.companyId,
        filialId: null,
        event: FUNNEL_COLUMNS_EVENT,
        payload: {},
        extraChannels: branches.map((branch) => companyBranchChannel(ctx.companyId, String(branch._id))),
    })
}

const log = (ctx: CompanyContext) => loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId })

const auditView = (column: FunnelColumnDto) => ({ ...column })

async function saveOrder(ctx: CompanyContext, ordem: string[]) {
    await FunnelLayout.updateOne({ companyId: ctx.companyId }, { $set: { ordem }, _auditContext: createAuditContext(ctx.auth.authId) })
}

/** Cria uma coluna de andamento logo depois de `afterKey` (ou no fim do kanban). */
export async function createFunnelColumn(ctx: CompanyContext, input: CreateColumnInput): Promise<FunnelBoardDto> {
    const { board } = await readBoard(ctx.companyId)
    if (board.colunas.length >= MAX_FUNNEL_COLUMNS) {
        throw new DomainError(409, `O funil já tem o máximo de ${MAX_FUNNEL_COLUMNS} colunas. Exclua uma coluna antes de criar outra.`, "COLUMN_LIMIT")
    }
    const { afterKey, ...fields } = input
    const key = newColumnKey()
    const column: FunnelColumnDto = { key, ...fields, tipo: "andamento" }
    const doc = new FunnelColumn({ ...column, companyId: ctx.companyId })
    doc.set("_auditContext", createAuditContext(ctx.auth.authId))
    await doc.save()
    await saveOrder(ctx, placeColumnAfter(board.ordem, key, afterKey ?? null))
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: COLUMN_AUDIT_ENTITY, entidadeId: key, acao: "CRIAR", depois: auditView(column) })
    log(ctx).info({ key }, "[funnel] Coluna do funil criada")
    return publishBoardChange(ctx)
}

/** Edita nome, cor, ícone, descrição e regras. Nas colunas de desfecho e venda, as regras não se aplicam. */
export async function updateFunnelColumn(ctx: CompanyContext, key: string, input: UpdateColumnInput): Promise<FunnelBoardDto> {
    const { board } = await readBoard(ctx.companyId)
    const current = columnOf(board, key)
    if (!current) throw columnNotFound()
    const fields: Partial<FunnelColumnDto> = { nome: input.nome, cor: input.cor, icone: input.icone, descricao: input.descricao }
    if (current.tipo === "andamento") Object.assign(fields, { permiteCriacao: input.permiteCriacao, cancelaCotacoes: input.cancelaCotacoes, exigeJustificativa: input.exigeJustificativa })
    const $set = Object.fromEntries(Object.entries(fields).filter(([field, value]) => value !== undefined && value !== current[field as keyof FunnelColumnDto]))
    if (!Object.keys($set).length) return board
    await FunnelColumn.updateOne({ companyId: ctx.companyId, key }, { $set, _auditContext: createAuditContext(ctx.auth.authId) })
    const after = { ...current, ...$set } as FunnelColumnDto
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: COLUMN_AUDIT_ENTITY, entidadeId: key, acao: "ATUALIZAR", antes: auditView(current), depois: auditView(after) })
    log(ctx).info({ key, campos: Object.keys($set) }, "[funnel] Coluna do funil alterada")
    return publishBoardChange(ctx)
}

/**
 * Exclui uma coluna vazia que não está em uso. Recusas (como no Opex): 409 `COLUMN_AUTOMATION_IN_USE`
 * (coluna de desfecho/venda ou alvo de automação) e 409 `COLUMN_NOT_EMPTY` (leads na coluna, contados
 * na empresa inteira). Se um lead entrar na coluna durante a exclusão, ela volta e a resposta é 409.
 */
export async function deleteFunnelColumn(ctx: CompanyContext, key: string): Promise<FunnelBoardDto> {
    const { board } = await readBoard(ctx.companyId)
    const column = columnOf(board, key)
    if (!column) throw columnNotFound()
    const usage = columnUsage(board, key)
    if (usage.papel) throw new DomainError(409, `${column.nome} é uma coluna de desfecho do funil (conversão, perda ou opt-out) e não pode ser excluída.`, "COLUMN_AUTOMATION_IN_USE", usage)
    if (usage.automacoes.length) {
        const names = usage.automacoes.map((name) => AUTOMATION_LABEL[name]).join(", ")
        throw new DomainError(409, `${column.nome} é usada pela automação ${names}. Troque a coluna da automação antes de excluí-la.`, "COLUMN_AUTOMATION_IN_USE", usage)
    }
    const leads = await Lead.countDocuments({ companyId: ctx.companyId, etapa: key })
    if (leads > 0) {
        const noun = leads === 1 ? "o lead" : `os ${leads.toLocaleString("pt-BR")} leads`
        throw new DomainError(409, `Mova ${noun} desta coluna antes de excluí-la.`, "COLUMN_NOT_EMPTY", { leads })
    }
    const stored = (await FunnelColumn.findOne({ companyId: ctx.companyId, key }).lean()) as IFunnelColumn | null
    await FunnelColumn.deleteOne({ companyId: ctx.companyId, key })
    await saveOrder(ctx, board.ordem.filter((item) => item !== key))
    // Corrida: um lead entrou na coluna entre a contagem e a exclusão — a coluna volta.
    const late = await Lead.countDocuments({ companyId: ctx.companyId, etapa: key })
    if (late > 0) {
        if (stored) await FunnelColumn.create(stored).catch(() => undefined)
        await saveOrder(ctx, board.ordem)
        // Outra instância pode ter lido o quadro sem a coluna no meio do caminho.
        await bumpVersion(ctx.companyId)
        clearFunnelBoardCache(ctx.companyId)
        throw new DomainError(409, "Um lead entrou nesta coluna enquanto você excluía. Mova os leads e tente de novo.", "COLUMN_NOT_EMPTY", { leads: late })
    }
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: COLUMN_AUDIT_ENTITY, entidadeId: key, acao: "EXCLUIR", antes: auditView(column) })
    log(ctx).info({ key }, "[funnel] Coluna do funil excluída")
    return publishBoardChange(ctx)
}

/** Nova ordem do kanban: precisa ter exatamente as colunas atuais (409 `COLUMNS_CHANGED`, como no Opex). */
export async function reorderFunnelColumns(ctx: CompanyContext, ordem: string[]): Promise<FunnelBoardDto> {
    const { board } = await readBoard(ctx.companyId)
    const same = ordem.length === board.ordem.length && [...ordem].sort().join("|") === [...board.ordem].sort().join("|")
    if (!same) throw new DomainError(409, "As colunas mudaram enquanto você reorganizava. Recarregue e tente de novo.", "COLUMNS_CHANGED")
    if (ordem.join("|") === board.ordem.join("|")) return board
    assertAutomationOrder({ ...board, ordem })
    await saveOrder(ctx, ordem)
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: COLUMN_AUDIT_ENTITY, entidadeId: "board", acao: "MOVER", antes: { ordem: board.ordem }, depois: { ordem } })
    return publishBoardChange(ctx)
}

/** Automações: cada uma aponta para uma coluna de andamento existente (400 com mensagem pt-BR). */
export async function updateFunnelAutomations(ctx: CompanyContext, input: AutomationsInput): Promise<FunnelBoardDto> {
    const { board } = await readBoard(ctx.companyId)
    for (const name of AUTOMATION_KEYS) {
        const key = input[name]
        if (key === null) continue
        const column = columnOf(board, key)
        if (!column) throw new DomainError(400, `${AUTOMATION_LABEL[name]}: a coluna "${key}" não existe no funil desta empresa.`, "COLUMN_NOT_FOUND")
        if (column.tipo !== "andamento") throw new DomainError(400, `${AUTOMATION_LABEL[name]}: escolha uma coluna em andamento (${column.nome} é um desfecho).`, "INVALID_AUTOMATION")
    }
    const automacoes: FunnelAutomations = { entrada: input.entrada, resposta: input.resposta, primeiraCotacao: input.primeiraCotacao }
    if (AUTOMATION_KEYS.every((name) => automacoes[name] === board.automacoes[name])) return board
    assertAutomationOrder({ ...board, automacoes })
    await FunnelLayout.updateOne({ companyId: ctx.companyId }, { $set: { automacoes }, _auditContext: createAuditContext(ctx.auth.authId) })
    const view = (value: FunnelAutomations) => Object.fromEntries(AUTOMATION_KEYS.map((name) => [name, value[name] ? { key: value[name], nome: labelOf(board, value[name]!) } : null]))
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: AUTOMATIONS_AUDIT_ENTITY, entidadeId: "board", acao: "ATUALIZAR", antes: view(board.automacoes), depois: view(automacoes) })
    log(ctx).info({ automacoes }, "[funnel] Automações do funil alteradas")
    return publishBoardChange(ctx)
}

/**
 * Restaurar padrão: recria as colunas de fábrica que faltam e devolve a elas nome, descrição, cor, ícone
 * e regras de fábrica; ordem de fábrica (colunas criadas pela pessoa no fim) e automações de fábrica.
 * Não apaga colunas criadas pela pessoa.
 */
export async function restoreFunnelBoard(ctx: CompanyContext): Promise<FunnelBoardDto> {
    const { board: before } = await readBoard(ctx.companyId)
    for (const column of DEFAULT_FUNNEL_COLUMNS) {
        const { key, tipo, ...fields } = column
        await FunnelColumn.updateOne(
            { companyId: ctx.companyId, key },
            { $set: fields, $setOnInsert: { tipo }, _auditContext: createAuditContext(ctx.auth.authId) },
            { upsert: true },
        )
    }
    const custom = kanbanColumns(before)
        .map((column) => column.key)
        .filter((key) => !DEFAULT_FUNNEL_ORDER.includes(key))
    const ordem = [...DEFAULT_FUNNEL_ORDER, ...custom]
    await FunnelLayout.updateOne({ companyId: ctx.companyId }, { $set: { ordem, automacoes: { ...DEFAULT_FUNNEL_AUTOMATIONS } }, _auditContext: createAuditContext(ctx.auth.authId) })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: AUTOMATIONS_AUDIT_ENTITY,
        entidadeId: "board",
        acao: "RESTAURAR",
        antes: { colunas: before.colunas, ordem: before.ordem, automacoes: before.automacoes },
        depois: { ordem, automacoes: DEFAULT_FUNNEL_AUTOMATIONS },
    })
    log(ctx).info("[funnel] Quadro do funil restaurado ao padrão")
    return publishBoardChange(ctx)
}
