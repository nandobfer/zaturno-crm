import { Types } from "mongoose"
import { isWithinScope } from "@nandobfer/perfix"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { isCompanyMember } from "@/features/users/services/company-members"
import { findScopedClient } from "@/features/clients/services/client-access"
import { normalizePhone } from "@/features/clients/utils/phone"
import { labelOf, type FunnelBoardDto } from "../board"
import type { CreateLeadBody } from "../schemas"
import type { LeadCardDto } from "../types"
import { createLead, findOpenLead } from "./lead-creation-service"
import { getLeadCard } from "./lead-query"
import { assertCreatableStage, getFunnelBoard } from "./funnel-board-service"

/**
 * Criação manual de lead (botão "+" das colunas que permitem criação no quadro da empresa), com
 * `funnel.create`. Lead de cliente da base ou TEMPORÁRIO (nome + WhatsApp → contato não
 * identificado, o mesmo tipo do número desconhecido). Ninguém cria lead que não veria.
 */

/** Responsável: sem valor, quem cria; outro usuário exige `funnel.assign` e acesso à empresa. */
export async function resolveCreator(ctx: CompanyContext, responsavelId: string | null | undefined): Promise<string | null> {
    if (responsavelId === undefined) return ctx.auth.userId
    if (responsavelId !== ctx.auth.userId && !ctx.can("funnel.assign")) {
        throw new DomainError(403, "Você não tem permissão para atribuir o lead a outra pessoa", "FORBIDDEN_ASSIGN")
    }
    if (responsavelId && !(await isCompanyMember(ctx.companyId, responsavelId))) {
        throw new DomainError(400, "O responsável escolhido não tem acesso a esta empresa", "INVALID_ASSIGNEE")
    }
    return responsavelId
}

export async function assertLeadInScope(ctx: CompanyContext, placement: { filialId: string | null; responsavelId: string | null }) {
    const scope = await ctx.scope("funnel.view")
    if (!isWithinScope(scope, { filial: placement.filialId, carteira: placement.responsavelId })) {
        throw new DomainError(403, "Você só pode criar leads da sua filial e da sua carteira", "OUT_OF_SCOPE")
    }
}

const alreadyInFunnel = (board: FunnelBoardDto, etapa: string) => new DomainError(409, `Já está no funil, em ${labelOf(board, etapa)}.`, "LEAD_ALREADY_OPEN")

async function resolveTemporaryBranch(ctx: CompanyContext, filialId: string | null | undefined): Promise<string | null> {
    const hasBranches = await Branch.exists({ companyId: ctx.companyId, ativa: true })
    if (!hasBranches) return null
    if (!filialId) throw new DomainError(400, "Selecione a filial do lead", "BRANCH_REQUIRED")
    if (!(await Branch.exists({ _id: filialId, companyId: ctx.companyId, ativa: true }))) {
        throw fieldDomainError(400, "Filial inexistente ou inativa nesta empresa", "INVALID_BRANCH", "filialId")
    }
    return filialId
}

/** Contato não identificado do celular (reaproveita o existente). Celular de cliente → 409. */
export async function ensureUnidentifiedContact(
    ctx: CompanyContext,
    input: { nome: string; celular: string; filialId: string | null; origem: "cadastro" | "importacao" },
): Promise<IContact> {
    const owner = (await Contact.findOne({ companyId: ctx.companyId, celular: input.celular, clientId: { $ne: null } }).select("clientId").lean()) as IContact | null
    if (owner?.clientId) {
        const client = await Client.findOne({ _id: owner.clientId, companyId: ctx.companyId }).select("razaoSocial").lean()
        throw new DomainError(409, `Este celular já é de um cliente cadastrado${client ? ` (${client.razaoSocial})` : ""}. Crie o lead pelo cliente.`, "PHONE_BELONGS_TO_CLIENT")
    }
    const contact = (await Contact.findOneAndUpdate(
        { companyId: new Types.ObjectId(ctx.companyId), celular: input.celular, clientId: null },
        {
            $setOnInsert: {
                nome: input.nome,
                origem: input.origem,
                whatsappValido: normalizePhone(input.celular).whatsappValido,
                filialId: input.filialId ? new Types.ObjectId(input.filialId) : null,
            },
            _auditContext: createAuditContext(ctx.auth.authId),
        },
        { upsert: true, returnDocument: "after" },
    ).lean()) as IContact
    return contact
}

export async function createManualLead(ctx: CompanyContext, input: CreateLeadBody): Promise<LeadCardDto> {
    await dbConnect()
    const board = await getFunnelBoard(ctx.companyId)
    assertCreatableStage(board, input.etapa)
    const responsavelId = await resolveCreator(ctx, input.responsavelId)

    if (input.tipo === "cliente") {
        const client = await findScopedClient(ctx, input.clientId)
        if (client.optOut) throw new DomainError(409, "Cliente em opt-out não volta ao funil.", "CLIENT_OPT_OUT")
        const open = await findOpenLead(ctx.companyId, { clientId: client._id })
        if (open) throw alreadyInFunnel(board, open.etapa)
        const filialId = client.filialId ? String(client.filialId) : null
        await assertLeadInScope(ctx, { filialId, responsavelId })
        const { lead, created } = await createLead({ companyId: ctx.companyId, etapa: input.etapa, clientId: client._id, filialId, responsavelId, origem: "manual", userId: ctx.auth.userId, authId: ctx.auth.authId })
        if (!created) throw alreadyInFunnel(board, lead.etapa)
        return getLeadCard(ctx, String(lead._id))
    }

    const filialId = await resolveTemporaryBranch(ctx, input.filialId)
    await assertLeadInScope(ctx, { filialId, responsavelId })
    const contact = await ensureUnidentifiedContact(ctx, { nome: input.nome, celular: input.celular, filialId, origem: "cadastro" })
    if (contact.optOutEm) throw new DomainError(409, "Este contato pediu para não receber mensagens (opt-out).", "CONTACT_OPT_OUT")
    const open = await findOpenLead(ctx.companyId, { contactId: contact._id })
    if (open) throw alreadyInFunnel(board, open.etapa)
    const { lead, created } = await createLead({
        companyId: ctx.companyId,
        etapa: input.etapa,
        contactId: contact._id,
        filialId: contact.filialId ? String(contact.filialId) : filialId,
        responsavelId,
        origem: "manual",
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
    })
    if (!created) throw alreadyInFunnel(board, lead.etapa)
    return getLeadCard(ctx, String(lead._id))
}
