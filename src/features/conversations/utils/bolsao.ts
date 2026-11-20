import type { PurchaseStatus } from "@/features/clients/constants"

/**
 * Regra da carteira (GO-DEV-708): para quem vai uma conversa SEM responsável. Função pura, usada
 * na mensagem recebida, no envio de campanha, no vínculo de contato, na devolução e na migração.
 *
 * - contato não identificado → Bolsão;
 * - envio de campanha com responsável do destinatário (vendedor do cliente ou rodízio, issue #245): elegível →
 *   atribuída a ele em qualquer situação de compra (inclusive inativo e sem compra), com a reserva da
 *   conversa; não elegível → Bolsão;
 * - conversa que foi ao Bolsão por reserva vencida (issue #245) fica lá até alguém assumir;
 * - cliente inativo → Bolsão (com ou sem vendedor);
 * - conversa que entrou no Bolsão por `sem_compra` (regra anterior da campanha, issue #5) fica lá até
 *   alguém assumir;
 * - cliente sem vendedor → Bolsão;
 * - vendedor da carteira não elegível → Bolsão;
 * - senão (ativo, em risco ou, fora de campanha, sem compra) → atribuída ao vendedor da carteira.
 */

export const BOLSAO_MOTIVOS = ["inativo", "sem_compra", "sem_vendedor", "vendedor_inelegivel", "nao_identificado", "reserva_vencida"] as const
export type BolsaoMotivo = (typeof BOLSAO_MOTIVOS)[number]

export const BOLSAO_MOTIVO_LABELS: Record<BolsaoMotivo, string> = {
    inativo: "Inativo",
    sem_compra: "Sem compra",
    sem_vendedor: "Sem vendedor",
    vendedor_inelegivel: "Vendedor indisponível",
    nao_identificado: "Não identificado",
    reserva_vencida: "Reserva vencida",
}

export interface OwnerRuleInput {
    clientId: string | null
    situacao: PurchaseStatus | null
    vendedorId: string | null
    vendedorElegivel: boolean
    /** Responsável calculado do destinatário da campanha (vendedor da carteira ou rodízio). */
    candidatoId?: string | null
    candidatoElegivel?: boolean
    /** Conversa que entrou no Bolsão por `sem_compra` (regra anterior da campanha): continua lá. */
    campanha?: boolean
    /** Conversa no Bolsão por reserva vencida (issue #245): continua lá até alguém assumir. */
    reservaVencida?: boolean
}

export type OwnerDecision =
    | { tipo: "atribuir"; userId: string; motivo: "carteira" | "rodizio" }
    | { tipo: "bolsao"; motivo: BolsaoMotivo }

export function resolveConversationOwner(input: OwnerRuleInput): OwnerDecision {
    if (!input.clientId) return { tipo: "bolsao", motivo: "nao_identificado" }
    if (input.candidatoId) {
        if (!input.candidatoElegivel) return { tipo: "bolsao", motivo: "vendedor_inelegivel" }
        return { tipo: "atribuir", userId: input.candidatoId, motivo: input.candidatoId === input.vendedorId ? "carteira" : "rodizio" }
    }
    if (input.reservaVencida) return { tipo: "bolsao", motivo: "reserva_vencida" }
    if (input.situacao === "inativo") return { tipo: "bolsao", motivo: "inativo" }
    if (input.campanha && input.situacao === "sem_compra") return { tipo: "bolsao", motivo: "sem_compra" }
    if (!input.vendedorId) return { tipo: "bolsao", motivo: "sem_vendedor" }
    if (!input.vendedorElegivel) return { tipo: "bolsao", motivo: "vendedor_inelegivel" }
    return { tipo: "atribuir", userId: input.vendedorId, motivo: "carteira" }
}
