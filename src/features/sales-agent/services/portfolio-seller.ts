import { User } from "@/lib/db/models/User"
import { decideConversationOwner } from "@/features/conversations/services/conversation-assignment"

export interface PortfolioSeller {
    id: string
    nome: string
    telefone: string
    email: string
}

/**
 * Vendedor da carteira do contato pela regra da carteira (o mesmo da passagem): vai no rodapé da
 * cotação do agente e recebe o aviso do envio. Bolsão ou sem cliente → `null` (só a empresa).
 */
export async function portfolioSeller(owner: Parameters<typeof decideConversationOwner>[0]): Promise<PortfolioSeller | null> {
    const decision = await decideConversationOwner(owner, { origem: "agente" })
    if (decision.tipo !== "atribuir") return null
    const user = await User.findById(decision.userId).select("nome telefone email").lean()
    return user ? { id: decision.userId, nome: user.nome ?? "", telefone: user.telefone ?? "", email: user.email ?? "" } : null
}
