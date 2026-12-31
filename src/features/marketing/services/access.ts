import { Types } from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation } from "@/lib/db/models/Conversation"
import { Lead } from "@/lib/db/models/Lead"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { AuthorizationError } from "@/lib/auth/errors"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { dbConnect } from "@/lib/db"
import { clientScopeFilter } from "@/features/clients/services/client-access"
import { conversationScopeFilter } from "@/features/conversations/services/conversation-access"
import { leadScopeFilter } from "@/features/funnel/services/lead-access"

/**
 * Acesso aos dados de Marketing (ZC-93): a permissão de Marketing nunca amplia o que a pessoa já vê. O contato precisa
 * estar ao alcance dela por um cliente, um lead ou uma conversa do escopo (filial e carteira); senão, 404.
 */
export const canViewMarketing = (ctx: Pick<CompanyContext, "can">) => ctx.can("marketing.view")

export function assertMarketing(ctx: CompanyContext, ...keys: PermissionKey[]): void {
    if (!keys.some((key) => ctx.can(key))) throw new AuthorizationError(403)
}

export const assertCanReadSettings = (ctx: CompanyContext) => assertMarketing(ctx, "marketing.view", "marketing.configure")

/** Configurar vale para a empresa inteira: exige a permissão e todas as filiais. */
export async function canConfigureMarketing(ctx: CompanyContext): Promise<boolean> {
    return reachesCompany(ctx, "marketing.configure")
}

async function reachesCompany(ctx: CompanyContext, key: PermissionKey): Promise<boolean> {
    if (!ctx.can(key)) return false
    const scope = await ctx.scope(key)
    return scope.allowed && (!scope.dimensions.filial || scope.dimensions.filial.kind === "global")
}

async function assertCompanyWide(ctx: CompanyContext, key: PermissionKey, message: string): Promise<void> {
    assertMarketing(ctx, key)
    if (!(await reachesCompany(ctx, key))) throw new DomainError(403, message, "MARKETING_SCOPE")
}

export const assertCanConfigureMarketing = (ctx: CompanyContext) => assertCompanyWide(ctx, "marketing.configure", "Configurar o Marketing exige acesso a todas as filiais da empresa")

/** Ligar, pausar e testar os envios vale para a empresa inteira (ZC-100). */
export const assertCanManageSends = (ctx: CompanyContext) => assertCompanyWide(ctx, "marketing.manage_sends", "Gerir os envios publicitários exige acesso a todas as filiais da empresa")

export async function findMarketingContact(ctx: CompanyContext, contactId: string): Promise<IContact> {
    const notFound = () => new DomainError(404, "Contato não encontrado")
    if (!Types.ObjectId.isValid(contactId)) throw notFound()
    await dbConnect()
    const contact = (await Contact.findOne({ _id: contactId, companyId: ctx.companyId }).lean()) as IContact | null
    if (!contact) throw notFound()
    if (contact.clientId && ctx.can("clients.view") && (await Client.exists({ $and: [await clientScopeFilter(ctx), { _id: contact.clientId }] }))) return contact
    if (ctx.can("funnel.view")) {
        const owner = contact.clientId ? { clientId: contact.clientId } : { clientId: null, contactId: contact._id }
        if (await Lead.exists({ $and: [await leadScopeFilter(ctx), owner] })) return contact
    }
    if (ctx.can("conversations.view") && (await Conversation.exists({ $and: [await conversationScopeFilter(ctx), { contactId: contact._id }] }))) return contact
    throw notFound()
}
