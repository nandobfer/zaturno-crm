import type { InferSchemaType, Types } from "mongoose"
import type { User } from "@/lib/db/models/User"
import { getAccessControl } from "./access"
import { parseCrmAssignment } from "./assignment"
import { withCompanyRoles } from "./company-roles"
import { buildAuthContext, type AuthContext } from "./context"
import { expandRegionalLinks } from "./regional-links"

type UserProfile = InferSchemaType<typeof User.schema> & { _id: Types.ObjectId }

/** Contexto real de um perfil já lido, com os cargos e vínculos de agora: a sessão e as rotinas que agem por alguém usam o mesmo. */
export async function authContextOf(profile: UserProfile, authId: string): Promise<AuthContext> {
    const assignment = parseCrmAssignment(profile.atribuicao)
    const { roles } = await getAccessControl().load(authId, assignment)
    return buildAuthContext({
        _id: profile._id,
        authId,
        nome: profile.nome,
        email: profile.email,
        ativo: profile.ativo,
        cargos: roles,
        // Regionais viram filiais aqui (ponto único): o escopo `filial` já cobre o resto.
        // Perfis por empresa (ZC-17) carregados junto: o contexto da empresa troca os globais por eles.
        empresas: await withCompanyRoles(await expandRegionalLinks(assignment.extra?.empresas ?? [])),
        ultimaEmpresaId: profile.ultimaEmpresaId ? String(profile.ultimaEmpresaId) : null,
        fotoKey: profile.fotoKey ?? "",
        telefone: profile.telefone ?? "",
        aceiteTermosVersao: profile.aceiteTermos?.versao ?? null,
        empresaPendente: profile.empresaPendente === true,
    })
}
