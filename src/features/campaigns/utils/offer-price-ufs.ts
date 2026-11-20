/**
 * UFs do preço da oferta na campanha (ADR 0004, fase 8). A venda ainda não existe: o preço é
 * estimado pela filial de quem recebe, então valem as UFs das filiais que estão no SEGMENTO e também
 * na OFERTA (a oferta só vale nas filiais dela). Segmento ou oferta "todas" = todas as filiais
 * listadas. Empresa sem filiais = Todas as UFs (`ufs: []`).
 */
export interface CampaignPriceUfs {
    ufs: string[]
    /** O segmento não tem nenhuma filial da oferta: o preço mostrado é o das UFs da oferta. */
    semFilialEmComum: boolean
}

interface BranchUf {
    id: string
    uf: string
}

export function campaignPriceUfs(branches: readonly BranchUf[], segmento: "todas" | readonly string[], oferta: "todas" | ReadonlyArray<{ id: string }>, ofertaUfs: readonly string[]): CampaignPriceUfs {
    if (branches.length === 0) return { ufs: [...ofertaUfs], semFilialEmComum: false }
    const inSegment = (id: string) => segmento === "todas" || segmento.includes(id)
    const inOffer = (id: string) => oferta === "todas" || oferta.some((branch) => branch.id === id)
    const ufs = [...new Set(branches.filter((branch) => inSegment(branch.id) && inOffer(branch.id)).map((branch) => branch.uf))].sort()
    return ufs.length > 0 ? { ufs, semFilialEmComum: false } : { ufs: [...ofertaUfs], semFilialEmComum: true }
}
