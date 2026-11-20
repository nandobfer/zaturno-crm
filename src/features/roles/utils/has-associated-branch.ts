/**
 * O usuário tem filial (ou regional) vinculada em TODAS as empresas que acessa?
 *
 * Com o escopo `filial` restrito, o usuário só vê dados das filiais vinculadas a ele na empresa
 * acessada; empresa sem filial vinculada = nenhum dado restrito por filial nela. Sem empresa
 * nenhuma, também não há filial.
 */
export function hasAssociatedBranch(usuario: { empresas?: readonly { filiais: readonly string[]; regionais?: readonly string[] }[] }): boolean {
    const empresas = usuario.empresas ?? []
    return empresas.length > 0 && empresas.every((link) => link.filiais.length > 0 || (link.regionais?.length ?? 0) > 0)
}
