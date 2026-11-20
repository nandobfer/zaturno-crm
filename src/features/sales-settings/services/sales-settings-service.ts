import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { SalesSettings, type ISalesSettings } from "@/lib/db/models/SalesSettings"
import { UserPreference, type IUserPreference } from "@/lib/db/models/UserPreference"
import { recordAudit } from "@/lib/audit/record"
import { AuthorizationError } from "@/lib/auth/errors"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { companyBranchChannel, publishCompanyEvent } from "@/lib/pusher/channels"
import { DEFAULT_SHOW_CANCELLED, SALES_SETTINGS_EVENT, type ClientHistoryPreferenceInput, type SalesPreferencesInput } from "../schemas"
import type { ClientHistoryPreferenceDto, SalesSettingsDto } from "../types"

/**
 * Exibição das cotações e propostas canceladas no histórico do cliente:
 * - padrão da empresa (Configurações › Vendas; alterar exige `settings.sales.preferences.edit`,
 *   auditado e publicado no canal da empresa);
 * - preferência do usuário na empresa (aba do histórico), que sobrescreve o padrão até ser apagada.
 * Efetiva = preferência do usuário ?? padrão da empresa.
 */

async function companyDefault(companyId: string): Promise<{ value: boolean; doc: ISalesSettings | null }> {
    const doc = (await SalesSettings.findOne({ companyId }).lean()) as ISalesSettings | null
    return { value: doc?.historicoCliente?.exibirCanceladas ?? DEFAULT_SHOW_CANCELLED, doc }
}

export async function getSalesSettings(ctx: CompanyContext): Promise<SalesSettingsDto> {
    await dbConnect()
    const { value, doc } = await companyDefault(ctx.companyId)
    return { exibirCanceladas: value, podeEditar: ctx.can("settings.sales.preferences.edit"), atualizadoEm: doc?.updatedAt ? new Date(doc.updatedAt).toISOString() : null }
}

export async function updateSalesSettings(ctx: CompanyContext, input: SalesPreferencesInput): Promise<SalesSettingsDto> {
    await dbConnect()
    const before = await companyDefault(ctx.companyId)
    const saved = (await SalesSettings.findOneAndUpdate(
        { companyId: ctx.companyId },
        { $set: { "historicoCliente.exibirCanceladas": input.exibirCanceladas, updatedAt: new Date() }, $setOnInsert: { companyId: new Types.ObjectId(ctx.companyId) } },
        { upsert: true, returnDocument: "after" },
    ).lean()) as ISalesSettings
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ConfiguracaoVendas",
        entidadeId: String(saved._id),
        acao: "ATUALIZAR",
        antes: { exibirCanceladas: before.value },
        depois: { exibirCanceladas: input.exibirCanceladas },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ exibirCanceladas: input.exibirCanceladas }, "[sales-settings] Exibição das canceladas no histórico do cliente atualizada")
    // Vale para todos: também nos canais de filial (quem tem filial restrita só assina esses).
    const branches = await Branch.find({ companyId: ctx.companyId }).select("_id").lean()
    await publishCompanyEvent({
        companyId: ctx.companyId,
        filialId: null,
        event: SALES_SETTINGS_EVENT,
        payload: {},
        extraChannels: branches.map((branch) => companyBranchChannel(ctx.companyId, String(branch._id))),
    })
    return getSalesSettings(ctx)
}

const assertHistoryViewer = (ctx: CompanyContext) => {
    if (!ctx.can("proposals.view") && !ctx.can("quotes.view")) throw new AuthorizationError(403)
}

const userFilter = (ctx: CompanyContext) => ({ companyId: new Types.ObjectId(ctx.companyId), userId: new Types.ObjectId(ctx.auth.userId) })

export async function getClientHistoryPreference(ctx: CompanyContext): Promise<ClientHistoryPreferenceDto> {
    assertHistoryViewer(ctx)
    await dbConnect()
    const [{ value: empresa }, own] = await Promise.all([companyDefault(ctx.companyId), UserPreference.findOne(userFilter(ctx)).lean() as Promise<IUserPreference | null>])
    const usuario = own?.historicoCliente?.exibirCanceladas ?? null
    return { empresa, usuario, efetiva: usuario ?? empresa }
}

/** Grava a preferência própria (`value`) ou a apaga (`null`: volta a seguir a empresa). */
export async function setClientHistoryPreference(ctx: CompanyContext, input: ClientHistoryPreferenceInput | null): Promise<ClientHistoryPreferenceDto> {
    assertHistoryViewer(ctx)
    await dbConnect()
    const value = input?.exibirCanceladas ?? null
    await UserPreference.updateOne(userFilter(ctx), { $set: { "historicoCliente.exibirCanceladas": value, updatedAt: new Date() } }, { upsert: true })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ exibirCanceladas: value }, "[sales-settings] Preferência do histórico do cliente gravada")
    return getClientHistoryPreference(ctx)
}
