import type { Types } from "mongoose"
import { User } from "@/lib/db/models/User"

/**
 * Celular do usuário no CRM (`users.telefone`): lido pelo WhatsApp (resumo matinal, visitas, cotação,
 * propostas, agente de vendas). Gravado pela edição do admin e pelo "Meu perfil". Devolve se mudou algo.
 */
export async function saveUserPhone(user: { _id: Types.ObjectId | string; telefone?: string | null }, telefone: string): Promise<boolean> {
    if ((user.telefone ?? "") === telefone) return false
    await User.updateOne({ _id: user._id }, { $set: { telefone } })
    return true
}
