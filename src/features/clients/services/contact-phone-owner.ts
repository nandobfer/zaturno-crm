import type { Types } from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { clientScopeFilter } from "./client-access"

/**
 * Celular único na EMPRESA (GO-DEV-709): um celular ativo pertence a um só cliente. Regra de
 * serviço (sem índice único): duplicados antigos continuam gravados, mas nenhum cadastro novo
 * (ficha, cadastro de cliente, importação, "+ Novo número") repete o celular de outro cliente.
 * O contato do MESMO cliente segue a regra própria (409 `CELULAR_TAKEN` / restaura o arquivado).
 */

/** Contato ativo de OUTRO cliente com este celular (`clientId` nulo = cliente ainda não criado). */
export async function findCelularOwner(companyId: string, celular: string, clientId: Types.ObjectId | string | null): Promise<IContact | null> {
    const others = clientId ? { $type: "objectId" as const, $ne: clientId } : { $type: "objectId" as const }
    return (await Contact.findOne({ companyId, celular, clientId: others, arquivadoEm: null }).lean()) as IContact | null
}

/**
 * 409 com o contato e o cliente donos do número; o nome do cliente só sai se estiver no escopo de quem grava.
 * `field` é o campo do formulário que recebe a mensagem (`details.fieldErrors`), em vez do toast (#157).
 */
export async function celularTakenError(ctx: CompanyContext, owner: IContact, field = "celular"): Promise<DomainError> {
    const client = (await Client.findOne({ ...(await clientScopeFilter(ctx)), _id: owner.clientId }).select("razaoSocial nomeFantasia").lean()) as {
        razaoSocial: string
        nomeFantasia?: string | null
    } | null
    if (!client) return fieldDomainError(409, "Este celular já está cadastrado em outro cliente da empresa", "CELULAR_TAKEN_COMPANY", field)
    const clienteNome = client.nomeFantasia || client.razaoSocial
    const message = `Este celular já é do contato ${owner.nome}, do cliente ${clienteNome}`
    return new DomainError(409, message, "CELULAR_TAKEN_COMPANY", {
        contactId: String(owner._id),
        clientId: String(owner.clientId),
        contatoNome: owner.nome,
        clienteNome,
        fieldErrors: [{ field, reason: message }],
    })
}

export async function assertCelularAvailable(ctx: CompanyContext, celular: string | null | undefined, clientId: Types.ObjectId | string | null, field = "celular"): Promise<void> {
    if (!celular) return
    const owner = await findCelularOwner(ctx.companyId, celular, clientId)
    if (owner) throw await celularTakenError(ctx, owner, field)
}
