import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"

/** Filial que vende na cotação: a UF dela define o preço e as ofertas que valem (ADR 0004, D-P4). */
export interface SaleBranch {
    id: string
    nome: string
    uf: string
}

/**
 * Filial da venda (D-P6): o padrão é a filial do cliente; outra filial só se estiver ativa e no
 * escopo `filial` de cotações de quem cota. A filial que a cotação já tem (`currentId`, escolhida
 * por outra pessoa) pode ser mantida. Sem filial (empresa sem filiais ou cliente sem filial) =
 * `null`, e o preço é o de "Todas as UFs".
 */
export async function resolveSaleBranch(ctx: CompanyContext, clientFilialId: string | null, requested?: string, currentId?: string | null): Promise<SaleBranch | null> {
    const id = requested ?? clientFilialId
    if (!id) return null
    if (!Types.ObjectId.isValid(id)) throw new DomainError(422, "Filial da venda inválida", "BRANCH_NOT_FOUND")
    const branch = await Branch.findOne({ _id: id, companyId: ctx.companyId }).select("nome uf ativa").lean()
    if (!branch) throw new DomainError(422, "Filial da venda inexistente", "BRANCH_NOT_FOUND")
    if (id !== clientFilialId && id !== currentId) {
        if (branch.ativa === false) throw new DomainError(422, "A filial da venda está inativa", "BRANCH_NOT_FOUND")
        const scope = await ctx.scope("quotes.view")
        const dim = scope.allowed ? scope.dimensions.filial : undefined
        if (!scope.allowed || (dim && dim.kind === "values" && !dim.values.includes(id))) {
            throw new DomainError(403, "Você só pode vender pelas filiais do seu escopo", "SALE_BRANCH_OUT_OF_SCOPE")
        }
    }
    return { id, nome: branch.nome, uf: branch.uf }
}
