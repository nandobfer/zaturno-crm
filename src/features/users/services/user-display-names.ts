import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"

type IdLike = { toString(): string } | string | null | undefined

/**
 * Nomes de EXIBIÇÃO por id de usuário (autor de mensagem, responsável, quem fez o evento).
 * Busca o perfil pelo id gravado no registro, sem depender de vínculo com a empresa nem de o
 * usuário estar ativo: quem entra pelo acesso amplo ou foi desativado continua identificado.
 * Não serve para validar responsável — para isso use `listCompanyMembers`/`isCompanyMember`.
 */
export async function userDisplayNames(ids: Iterable<IdLike>): Promise<Map<string, string>> {
    const unique = [...new Set([...ids].filter(Boolean).map(String))].filter((id) => Types.ObjectId.isValid(id))
    if (!unique.length) return new Map()
    await dbConnect()
    const users = await User.find({ _id: { $in: unique.map((id) => new Types.ObjectId(id)) } }).select("_id nome").lean()
    return new Map(users.map((user) => [String(user._id), user.nome]))
}
