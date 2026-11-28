import { fail, warnResult, type IntegrationTester } from "@/features/integrations/testers/types"
import { shortRef } from "../version"

/**
 * Teste da integração Perfix: catálogo carregado, perfis acessíveis, Administrador ativo, perfil padrão dos novos
 * usuários válido (aviso quando não estiver: o cadastro fica fechado) e GitHub acessível para verificar versão nova
 * (aviso quando não estiver).
 */
export const testPerfix: IntegrationTester = async ({ emit }) => {
    const { getPerfixOverview, hasActiveAdministrator } = await import("./status")
    const overview = await getPerfixOverview().catch((error: unknown) => fail(`Não foi possível ler os perfis: ${error instanceof Error ? error.message : String(error)}`))
    emit("success", `Catálogo carregado: ${overview.permissoes} permissões e ${overview.escopos.length} escopos`)
    emit("success", `${overview.perfisGlobais.length} perfil(is) global(is) na hierarquia`)
    if (!hasActiveAdministrator(overview.perfisGlobais)) fail("O perfil Administrador (acesso total) não está ativo: rode o bootstrap do administrador")
    emit("success", "Administrador ativo")

    const warnings: string[] = []
    const { getSignupSettings } = await import("@/features/auth/services/signup-settings")
    const signup = await getSignupSettings()
    const role = signup.roleOptions.find((item) => item.id === signup.defaultRoleId)
    if (role) emit("success", `Perfil padrão dos novos usuários: ${role.nome}`)
    else {
        emit("warn", "Sem perfil padrão válido: o cadastro de novos usuários está fechado")
        warnings.push("cadastro de novos usuários fechado")
    }

    const { getPerfixVersion } = await import("./version-check")
    const version = await getPerfixVersion()
    emit("info", `Versão em uso: ${version.pinnedRef ? shortRef(version.pinnedRef) : "commit não identificado"}${version.packageVersion ? ` (pacote ${version.packageVersion})` : ""}`)
    if (version.update.status === "error") {
        emit("warn", version.update.message)
        warnings.push("GitHub inacessível")
    } else emit("success", version.update.behindMain === 0 ? "Em dia com a main" : `A main tem ${version.update.behindMain} commit(s) à frente`)

    return warnings.length ? warnResult(`Perfix carregado, com aviso: ${warnings.join(" e ")}`) : "Perfix carregado e em dia"
}
