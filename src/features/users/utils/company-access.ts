/**
 * Espelho de `resolveCompanyAccess` para a tela de usuários: com perfis selecionados e nenhum
 * deles restringindo o escopo `empresa`, o usuário acessa todas as empresas ativas (o vínculo
 * passa a servir só para definir filiais). Sem perfil, o acesso é só às vinculadas.
 */
export function grantsAllCompanies(roles: ReadonlyArray<{ escopos?: readonly string[] }>): boolean {
    return roles.length > 0 && roles.every((role) => !(role.escopos ?? []).includes("empresa"))
}
