import type { Types } from "mongoose"
import type { IMarketingMetaForm, IMetaFormConfig } from "@/lib/db/models/MarketingMetaForm"
import { receivingScope, scopeCoversBranch } from "@/features/conversations/services/seller-eligibility"
import { isCompanyMember } from "@/features/users/services/company-members"

/** Quem recebe a oportunidade do formulário (ZC-96, D3). Só escolhe: a posição do rodízio avança junto com a gravação. */
export type DistributionResult = { ok: true; responsavelId: string | null; turno: { de: number; para: number } | null } | { ok: false }

/** Vinculado à empresa, ativo, com acesso ao funil e à filial. */
export async function canReceiveLead(companyId: string, userId: string, filialId: string | null): Promise<boolean> {
    if (!(await isCompanyMember(companyId, userId))) return false
    const scope = await receivingScope(companyId, userId, { receber: "funnel.view", ver: "funnel.view" })
    return scopeCoversBranch(scope, filialId)
}

export async function chooseSeller(
    form: Pick<IMarketingMetaForm, "companyId" | "posicaoRodizio"> & { configuracao: Pick<IMetaFormConfig, "distribuicao" | "alternativa" | "vendedorId" | "rodizio"> },
    destino: { filialId: string | null; carteiraId: Types.ObjectId | string | null },
): Promise<DistributionResult> {
    const companyId = String(form.companyId)
    const { distribuicao, alternativa, vendedorId, rodizio } = form.configuracao
    // Cliente com dono mantém o dono, qualquer que seja a regra do formulário.
    if (destino.carteiraId && (await canReceiveLead(companyId, String(destino.carteiraId), destino.filialId))) return { ok: true, responsavelId: String(destino.carteiraId), turno: null }
    const mode = distribuicao === "carteira" ? alternativa : distribuicao
    if (mode === "sem_responsavel") return { ok: true, responsavelId: null, turno: null }
    if (mode === "fixo") return vendedorId && (await canReceiveLead(companyId, String(vendedorId), destino.filialId)) ? { ok: true, responsavelId: String(vendedorId), turno: null } : { ok: false }
    for (let step = 0; step < rodizio.length; step++) {
        const candidate = String(rodizio[(form.posicaoRodizio + step) % rodizio.length])
        if (await canReceiveLead(companyId, candidate, destino.filialId)) return { ok: true, responsavelId: candidate, turno: { de: form.posicaoRodizio, para: (form.posicaoRodizio + step + 1) % rodizio.length } }
    }
    return { ok: false }
}
