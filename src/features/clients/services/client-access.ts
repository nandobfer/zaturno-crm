import { Types } from "mongoose"
import { isWithinScope } from "@nandobfer/perfix"
import { Branch } from "@/lib/db/models/Branch"
import { Client, type IClient } from "@/lib/db/models/Client"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { IMPOSSIBLE_FILTER, type ScopeFieldMap } from "@/lib/permissions/scope-query"
import { isCompanyMember } from "@/features/users/services/company-members"

/**
 * Acesso a clientes dentro da empresa e do escopo do usuário: `filial → filialId`,
 * `carteira → vendedorId` (itens próprios e, com "Ver o Bolsão", os sem vendedor). Fora do escopo = 404.
 */

export const CLIENT_SCOPE_FIELDS: ScopeFieldMap = { filial: "filialId", carteira: "vendedorId" }

export const clientNotFound = () => new DomainError(404, "Cliente não encontrado")

/**
 * Tira do filtro de carteira os clientes sem vendedor (o Bolsão). Só age quando a carteira é
 * restrita (`vendedorId: { $in: [...] }`); sem restrição, o filtro volta igual.
 */
export function withoutUnassignedClients(filter: Record<string, unknown>): Record<string, unknown> {
    const condition = filter.vendedorId as { $in?: unknown[] } | undefined
    if (!condition || !Array.isArray(condition.$in)) return filter
    const own = condition.$in.filter((value) => value !== null)
    return own.length ? { ...filter, vendedorId: { $in: own } } : { ...IMPOSSIBLE_FILTER }
}

/**
 * Escopo + Bolsão: com a carteira restrita e sem `conversations.bolsao` ("Ver o Bolsão"), a
 * pessoa vê só os próprios clientes — lista, ficha, exportação e público de campanha.
 */
export async function clientScopeFilter(ctx: CompanyContext): Promise<Record<string, unknown>> {
    const filter = await ctx.scopedFilter("clients.view", CLIENT_SCOPE_FIELDS)
    return ctx.can("conversations.bolsao") ? filter : withoutUnassignedClients(filter)
}

/** Cliente da empresa e do escopo; senão 404. */
export async function findScopedClient(ctx: CompanyContext, clientId: string): Promise<IClient> {
    if (!Types.ObjectId.isValid(clientId)) throw clientNotFound()
    const filter = await clientScopeFilter(ctx)
    const client = await Client.findOne({ ...filter, _id: clientId }).lean()
    if (!client) throw clientNotFound()
    return client as IClient
}

/** A empresa possui ao menos uma filial ativa (independe do escopo de quem pergunta). */
export async function companyHasBranches(companyId: string): Promise<boolean> {
    return Boolean(await Branch.exists({ companyId, ativa: true }))
}

/**
 * Valida filial e vendedor e garante que o registro resultante fica DENTRO do escopo de quem
 * grava — ninguém cria cliente que não veria.
 * - Empresa com filiais: filial obrigatória, da própria empresa e ativa.
 * - Empresa sem filiais: o cliente fica sem filial (`null`).
 */
export async function assertClientPlacement(
    ctx: CompanyContext,
    placement: { filialId: string | null; vendedorId: string | null },
    /** Agente Garimpeiro (ZC-50): sem filial pelo endereço (empate ou nenhuma), o cliente fica sem filial. */
    options: { allowNoBranch?: boolean } = {},
): Promise<void> {
    if (placement.filialId) {
        const branch = await Branch.exists({ _id: placement.filialId, companyId: ctx.companyId, ativa: true })
        if (!branch) throw fieldDomainError(400, "Filial inexistente ou inativa nesta empresa", "INVALID_BRANCH", "filialId")
    } else if (!options.allowNoBranch && (await companyHasBranches(ctx.companyId))) {
        throw new DomainError(400, "Selecione a filial do cliente", "BRANCH_REQUIRED")
    }
    if (placement.vendedorId && !(await isCompanyMember(ctx.companyId, placement.vendedorId))) {
        throw fieldDomainError(400, "O vendedor informado não tem acesso a esta empresa", "INVALID_SELLER", "vendedorId")
    }
    const scope = await ctx.scope("clients.view")
    const semBolsao = !placement.vendedorId && scope.allowed && scope.dimensions.carteira?.kind === "values" && !ctx.can("conversations.bolsao")
    if (semBolsao || !isWithinScope(scope, { filial: placement.filialId, carteira: placement.vendedorId })) {
        throw new DomainError(403, "Você só pode cadastrar clientes da sua filial e da sua carteira", "OUT_OF_SCOPE")
    }
}
