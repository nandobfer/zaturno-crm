import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { CustomField, type ICustomField } from "@/lib/db/models/CustomField"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { normalizeText } from "@/lib/constants/ufs"
import { getEntitySource } from "@/features/data-sources/services/data-source-service"
import { CONNECTORS, type ConnectorId, type SourceFieldColumn } from "@/features/data-sources/constants"
import { resolvePanels, type PanelSetting } from "@/features/data-sources/panels/config"
import { DataSource } from "@/lib/db/models/DataSource"
import { CUSTOM_FIELDS_EVENT, CUSTOM_FIELD_LIMITS, LEGACY_DECIMALS, usoDisponivel, type CustomFieldDecimals, type CustomFieldEntity, type CustomFieldFiller, type CustomFieldTone, type CustomFieldType, type CustomFieldUse } from "../constants"
import { customFieldKeyFromLabel, type CustomFieldData, type CustomFieldUpdate } from "../schemas"
import type { CustomFieldDto, CustomFieldSettingsDto, PausedReason } from "../types"

/**
 * Definições dos campos personalizados da empresa. Toda leitura e gravação filtra pelo
 * `companyId` da empresa da rota; campo de outra empresa = 404.
 */

export function toCustomFieldDto(field: ICustomField): CustomFieldDto {
    return {
        id: String(field._id),
        entidade: field.entidade as CustomFieldEntity,
        chave: field.chave,
        rotulo: field.rotulo,
        descricao: field.descricao ?? "",
        tipo: field.tipo as CustomFieldType,
        opcoes: [...(field.opcoes ?? [])],
        // Campo número criado antes da opção continua decimal (até 2 casas).
        casasDecimais: field.tipo === "numero" ? ((field.casasDecimais as CustomFieldDecimals | null | undefined) ?? LEGACY_DECIMALS) : null,
        preenchidoPor: (field.preenchidoPor ?? "usuarios") as CustomFieldFiller,
        colunaFonte: field.preenchidoPor === "fonte" ? (field.colunaFonte ?? null) : null,
        permissao: (field.permissao ?? null) as PermissionKey | null,
        apresentacao: {
            destaque: Boolean(field.apresentacao?.destaque),
            tom: (field.apresentacao?.tom ?? "neutro") as CustomFieldTone,
            tempoDecorrido: Boolean(field.apresentacao?.tempoDecorrido),
        },
        obrigatorio: Boolean(field.obrigatorio),
        interno: field.entidade === "produtos" && Boolean(field.interno),
        grupo: field.grupo ?? "",
        ordem: field.ordem ?? 0,
        usos: {
            lista: Boolean(field.usos?.lista),
            filtro: Boolean(field.usos?.filtro),
            // Campo gravado antes do uso existir é lido como desligado; fora do cliente, sempre desligado.
            funil: usoDisponivel("funil", field.entidade as CustomFieldEntity) && Boolean(field.usos?.funil),
        } satisfies Record<CustomFieldUse, boolean>,
        arquivado: Boolean(field.arquivadoEm),
    }
}

/** Campos ATIVOS da entidade, na ordem — usados pela ficha, pelo formulário e pela validação dos valores. */
export async function getActiveCustomFields(companyId: string, entidade: CustomFieldEntity): Promise<CustomFieldDto[]> {
    await dbConnect()
    const fields = await CustomField.find({ companyId, entidade, arquivadoEm: null }).sort({ ordem: 1, _id: 1 }).lean()
    return (fields as ICustomField[]).map(toCustomFieldDto)
}

/**
 * Campos ativos que a pessoa pode VER (permissão do campo; ex.: crédito exige `clients.credit.view`):
 * a ficha, o formulário e os valores do cliente passam só por eles.
 */
export async function getVisibleCustomFields(ctx: Pick<CompanyContext, "companyId" | "can">, entidade: CustomFieldEntity): Promise<CustomFieldDto[]> {
    return (await getActiveCustomFields(ctx.companyId, entidade)).filter((def) => !def.permissao || ctx.can(def.permissao))
}

/**
 * Integração com colunas que não é a fonte dos clientes: desligada pela empresa (`ativo: false`)
 * ou trocada por outra fonte (sem a entidade `clientes`). Os campos ligados a ela seguem gerenciáveis.
 */
async function pausedSource(companyId: string, ownerConector: ConnectorId | null): Promise<{ nome: string; conector: ConnectorId; motivo: PausedReason } | null> {
    const sources = await DataSource.find({ companyId, $or: [{ ativo: false }, { entidades: { $ne: "clientes" } }] }).select("conector nome ativo").lean()
    const found = sources.find((source) => {
        const connector = CONNECTORS[source.conector as ConnectorId]
        return source.conector !== ownerConector && connector && connector.colunasCampos.length > 0
    })
    return found ? { nome: found.nome, conector: found.conector as ConnectorId, motivo: found.ativo === false ? "desligada" : "outra_fonte" } : null
}

/**
 * Aba "Ficha do cliente" (ou Configurações › Produtos): todos os campos (arquivados por último), a
 * fonte dona dos clientes e a pausada. Produto não tem fonte nos campos (preenchido pelas pessoas).
 */
export async function getCustomFieldSettings(ctx: CompanyContext, entidade: CustomFieldEntity = "clientes"): Promise<CustomFieldSettingsDto> {
    await dbConnect()
    const isProduct = entidade === "produtos"
    const [fields, source] = await Promise.all([
        CustomField.find({ companyId: ctx.companyId, entidade }).sort({ ordem: 1, _id: 1 }).lean(),
        isProduct ? null : getEntitySource(ctx.companyId, "clientes"),
    ])
    const dtos = (fields as ICustomField[]).map(toCustomFieldDto)
    const paused = isProduct ? null : await pausedSource(ctx.companyId, source?.conector ?? null)
    return {
        campos: [...dtos.filter((field) => !field.arquivado), ...dtos.filter((field) => field.arquivado)],
        fonteClientes: source ? { nome: source.nome, conector: source.conector, colunas: [...CONNECTORS[source.conector].colunasCampos], paineis: source.paineis ?? [] } : null,
        fontePausada: paused
            ? { nome: paused.nome, conector: paused.conector, colunas: [...CONNECTORS[paused.conector].colunasCampos], motivo: paused.motivo }
            : null,
        limite: CUSTOM_FIELD_LIMITS.porEntidade,
    }
}

const limitReached = () =>
    new DomainError(409, `Limite de ${CUSTOM_FIELD_LIMITS.porEntidade} campos ativos atingido: arquive um campo antes de criar ou restaurar outro`, "CUSTOM_FIELD_LIMIT")

async function assertBelowLimit(companyId: string, entidade: CustomFieldEntity) {
    if ((await CustomField.countDocuments({ companyId, entidade, arquivadoEm: null })) >= CUSTOM_FIELD_LIMITS.porEntidade) throw limitReached()
}

/** "Preenchido pela fonte" só existe quando a empresa tem uma fonte dona dos clientes (produto: nunca). */
async function assertSourceForFiller(companyId: string, preenchidoPor: CustomFieldFiller | undefined, entidade: CustomFieldEntity) {
    if (preenchidoPor !== "fonte") return
    if (entidade === "produtos") throw new DomainError(422, "Campos do produto são preenchidos pelas pessoas (cadastro e planilha)", "SOURCE_REQUIRED")
    if (!(await getEntitySource(companyId, "clientes"))) {
        throw new DomainError(422, "A empresa não tem uma fonte dos clientes: o campo só pode ser preenchido pelas pessoas", "SOURCE_REQUIRED")
    }
}

/**
 * A coluna precisa existir no conector da fonte dona, ter o mesmo tipo do campo e não estar ligada a
 * outro campo da empresa.
 */
async function assertSourceColumn(companyId: string, entidade: CustomFieldEntity, coluna: string | null, tipo: CustomFieldType, exceptId?: string): Promise<SourceFieldColumn | null> {
    if (!coluna) return null
    const source = await getEntitySource(companyId, "clientes")
    const column = source ? CONNECTORS[source.conector].colunasCampos.find((item) => item.coluna === coluna) : undefined
    if (!source || !column) throw new DomainError(422, `A fonte dos clientes não tem a coluna "${coluna}"`, "SOURCE_COLUMN_UNKNOWN", { campo: "colunaFonte" })
    if (column.tipo !== tipo) throw new DomainError(422, `A coluna "${column.rotulo}" do ${source.nome} é do tipo ${column.tipo}: crie o campo com esse tipo`, "SOURCE_COLUMN_TYPE", { campo: "colunaFonte" })
    const taken = await CustomField.exists({ companyId, entidade, colunaFonte: coluna, preenchidoPor: "fonte", arquivadoEm: null, ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
    if (taken) throw new DomainError(409, `A coluna "${column.rotulo}" já alimenta outro campo`, "SOURCE_COLUMN_TAKEN", { campo: "colunaFonte" })
    return column
}

async function notify(ctx: CompanyContext, entidade: CustomFieldEntity) {
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: CUSTOM_FIELDS_EVENT, payload: { entidade } })
}

/** Chave gerada do rótulo: se já existe (mesmo arquivada), acrescenta _2, _3…; chave digitada nunca muda. */
async function freeKey(companyId: string, entidade: CustomFieldEntity, base: string): Promise<string> {
    for (let n = 1; n <= 20; n++) {
        const candidate = n === 1 ? base : `${base.slice(0, CUSTOM_FIELD_LIMITS.chave - 3)}_${n}`
        if (!(await CustomField.exists({ companyId, entidade, chave: candidate }))) return candidate
    }
    return base
}

export async function createCustomField(ctx: CompanyContext, input: CustomFieldData): Promise<CustomFieldDto> {
    await dbConnect()
    await assertBelowLimit(ctx.companyId, input.entidade)
    await assertSourceForFiller(ctx.companyId, input.preenchidoPor, input.entidade)
    // A permissão para ver o valor vem da coluna (o mesmo dado no cartão da ficha já exige essa permissão).
    const column = await assertSourceColumn(ctx.companyId, input.entidade, input.colunaFonte, input.tipo)
    const chave = input.chave ?? (await freeKey(ctx.companyId, input.entidade, customFieldKeyFromLabel(input.rotulo)))
    // A chave é única também entre os arquivados: o valor antigo continua gravado com ela.
    if (await CustomField.exists({ companyId: ctx.companyId, entidade: input.entidade, chave })) {
        throw new DomainError(409, `Já existe um campo com a chave "${chave}" (talvez arquivado): escolha outra chave`, "CUSTOM_FIELD_KEY_TAKEN", { campo: "chave" })
    }
    const last = await CustomField.findOne({ companyId: ctx.companyId, entidade: input.entidade }).sort({ ordem: -1 }).select("ordem").lean()
    // Campo ligado a coluna da fonte: as casas decimais vêm da coluna (ex.: notas e veículos são inteiros).
    const casasDecimais = input.tipo === "numero" ? (column ? (column.casasDecimais ?? LEGACY_DECIMALS) : input.casasDecimais) : null
    const field = new CustomField({ ...input, casasDecimais, chave, permissao: column?.permissao ?? null, companyId: new Types.ObjectId(ctx.companyId), ordem: (last?.ordem ?? 0) + 1 })
    field.set("_auditContext", createAuditContext(ctx.auth.authId))
    try {
        await field.save()
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw new DomainError(409, `Já existe um campo com a chave "${chave}"`, "CUSTOM_FIELD_KEY_TAKEN", { campo: "chave" })
        throw error
    }
    const dto = toCustomFieldDto(field)
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "CampoPersonalizado", entidadeId: dto.id, acao: "CRIAR", depois: snapshot(dto) })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ campo: chave, entidade: input.entidade }, "[custom-fields] Campo criado")
    await notify(ctx, input.entidade)
    return dto
}

const snapshot = (field: CustomFieldDto) => ({
    chave: field.chave,
    rotulo: field.rotulo,
    descricao: field.descricao,
    tipo: field.tipo,
    opcoes: field.opcoes,
    casasDecimais: field.casasDecimais,
    preenchidoPor: field.preenchidoPor,
    colunaFonte: field.colunaFonte,
    obrigatorio: field.obrigatorio,
    interno: field.interno,
    grupo: field.grupo,
    usos: field.usos,
    apresentacao: field.apresentacao,
    permissao: field.permissao,
    arquivado: field.arquivado,
})

/** Campo da empresa e de uma das entidades da tela que chamou (campo de produto pela Ficha do cliente = 404). */
async function findField(ctx: CompanyContext, id: string, entidades: readonly CustomFieldEntity[]): Promise<ICustomField> {
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Campo não encontrado", "NOT_FOUND")
    const field = await CustomField.findOne({ _id: id, companyId: ctx.companyId, entidade: { $in: entidades } }).lean()
    if (!field) throw new DomainError(404, "Campo não encontrado", "NOT_FOUND")
    return field as ICustomField
}

export async function updateCustomField(ctx: CompanyContext, id: string, input: CustomFieldUpdate, entidades: readonly CustomFieldEntity[]): Promise<CustomFieldDto> {
    await dbConnect()
    const current = await findField(ctx, id, entidades)
    const before = toCustomFieldDto(current)
    const entidade = before.entidade

    if (input.opcoes !== undefined) {
        // Opções só crescem: um valor gravado nunca fica fora da lista.
        const next = new Set(input.opcoes.map(normalizeText))
        const removed = before.opcoes.filter((option) => !next.has(normalizeText(option)))
        if (removed.length) throw new DomainError(422, `Opções não podem ser removidas: ${removed.join(", ")}`, "OPTION_REMOVAL_NOT_ALLOWED", { campo: "opcoes" })
        if (input.opcoes.length === 0 && before.opcoes.length > 0) throw new DomainError(422, "Informe ao menos uma opção", "VALIDATION_ERROR", { campo: "opcoes" })
    }
    if (input.preenchidoPor !== undefined && input.preenchidoPor !== before.preenchidoPor) await assertSourceForFiller(ctx.companyId, input.preenchidoPor, entidade)
    if (input.arquivado === false && before.arquivado) await assertBelowLimit(ctx.companyId, entidade)
    const nextFiller = input.preenchidoPor ?? before.preenchidoPor
    const nextColumn = nextFiller === "fonte" ? (input.colunaFonte !== undefined ? input.colunaFonte || null : before.colunaFonte) : null
    // Campo de coluna com permissão própria (crédito, compras): trocar quem preenche ou a coluna deixaria os
    // valores já gravados sem a permissão. O caminho é desligar em "Dados do {fonte}" e criar outro campo.
    if (before.permissao && nextColumn !== before.colunaFonte) {
        throw new DomainError(422, `${before.rotulo} vem de uma coluna com permissão própria: para trocar, desligue o campo e crie outro`, "SOURCE_COLUMN_LOCKED", { campo: "preenchidoPor" })
    }
    const column = nextColumn !== before.colunaFonte || (input.arquivado === false && nextColumn) ? await assertSourceColumn(ctx.companyId, entidade, nextColumn, before.tipo, id) : undefined

    const preenchidoPor = input.preenchidoPor ?? before.preenchidoPor
    const $set: Record<string, unknown> = {}
    for (const key of ["rotulo", "descricao", "grupo"] as const) if (input[key] !== undefined) $set[key] = input[key]
    if (input.opcoes !== undefined && before.opcoes.length > 0) $set.opcoes = input.opcoes
    if (input.casasDecimais !== undefined && before.tipo === "numero") $set.casasDecimais = input.casasDecimais
    if (input.usos) {
        for (const [use, value] of Object.entries(input.usos)) {
            if (value !== undefined) $set[`usos.${use}`] = value && usoDisponivel(use as CustomFieldUse, entidade)
        }
    }
    if (input.preenchidoPor !== undefined) $set.preenchidoPor = input.preenchidoPor
    if (nextColumn !== before.colunaFonte) {
        $set.colunaFonte = nextColumn
        $set.permissao = column?.permissao ?? null
    }
    if (input.apresentacao) for (const [key, value] of Object.entries(input.apresentacao)) if (value !== undefined) $set[`apresentacao.${key}`] = value
    // Campo da fonte nunca é obrigatório na tela.
    if (input.obrigatorio !== undefined || preenchidoPor === "fonte") $set.obrigatorio = preenchidoPor === "usuarios" && (input.obrigatorio ?? before.obrigatorio)
    if (input.interno !== undefined) $set.interno = entidade === "produtos" && input.interno
    if (input.arquivado !== undefined) $set.arquivadoEm = input.arquivado ? (current.arquivadoEm ?? new Date()) : null

    await CustomField.updateOne({ _id: current._id, companyId: ctx.companyId }, { $set, _auditContext: createAuditContext(ctx.auth.authId) })
    const after = toCustomFieldDto((await CustomField.findOne({ _id: current._id, companyId: ctx.companyId }).lean()) as ICustomField)
    const antes: Record<string, unknown> = {}
    const depois: Record<string, unknown> = {}
    const [a, b] = [snapshot(before), snapshot(after)] as Array<Record<string, unknown>>
    for (const key of Object.keys(b!)) {
        if (JSON.stringify(a![key]) !== JSON.stringify(b![key])) {
            antes[key] = a![key]
            depois[key] = b![key]
        }
    }
    if (Object.keys(depois).length) {
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "CampoPersonalizado", entidadeId: id, acao: "ATUALIZAR", antes, depois })
        await notify(ctx, entidade)
    }
    return after
}

/** Nova ordem dos campos ATIVOS da entidade (a lista precisa ter exatamente esses campos). */
export async function reorderCustomFields(ctx: CompanyContext, entidade: CustomFieldEntity, ids: string[]): Promise<CustomFieldDto[]> {
    await dbConnect()
    const active = await CustomField.find({ companyId: ctx.companyId, entidade, arquivadoEm: null }).select("_id").lean()
    const expected = new Set(active.map((field) => String(field._id)))
    if (ids.length !== expected.size || new Set(ids).size !== ids.length || ids.some((id) => !expected.has(id))) {
        throw new DomainError(409, "A lista de campos mudou: recarregue e tente de novo", "CUSTOM_FIELDS_CHANGED")
    }
    await CustomField.bulkWrite(ids.map((id, index) => ({ updateOne: { filter: { _id: new Types.ObjectId(id), companyId: new Types.ObjectId(ctx.companyId) }, update: { $set: { ordem: index + 1 } } } })))
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "CampoPersonalizado", entidadeId: "ordem", acao: "ATUALIZAR", depois: { entidade, ordem: ids } })
    await notify(ctx, entidade)
    return getActiveCustomFields(ctx.companyId, entidade)
}

/**
 * Painéis da ficha (fase 5): ligar/desligar e ordem, gravados na fonte dona dos clientes. A ficha e
 * as rotas dos painéis passam a respeitar para todos; as permissões de cada painel continuam valendo.
 */
export async function updateClientPanels(ctx: CompanyContext, input: PanelSetting[]): Promise<PanelSetting[]> {
    await dbConnect()
    const source = await getEntitySource(ctx.companyId, "clientes")
    const offered = source ? CONNECTORS[source.conector].capacidades : []
    if (!source || offered.length === 0) throw new DomainError(409, "A fonte dos clientes não oferece painéis para a ficha", "NO_SOURCE_PANELS")
    if (input.some((item) => !offered.includes(item.painel)) || new Set(input.map((item) => item.painel)).size !== input.length) {
        throw new DomainError(400, `O ${source.nome} não oferece um dos painéis enviados`, "INVALID_PANELS")
    }
    const paineis = resolvePanels(offered, input)
    await DataSource.updateOne({ _id: new Types.ObjectId(source.id), companyId: new Types.ObjectId(ctx.companyId) }, { $set: { "parametros.paineis": paineis } })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "FonteDeDados", entidadeId: source.id, acao: "ATUALIZAR", antes: { paineis: source.paineis ?? null }, depois: { paineis } })
    loggerFor({ companyId: ctx.companyId }).info({ fonteId: source.id, paineis }, "[custom-fields] Painéis da ficha atualizados")
    await notify(ctx, "clientes")
    return paineis
}
