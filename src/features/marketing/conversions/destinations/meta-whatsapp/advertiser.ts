import type { DestinationOutcome } from "../../destination-contract"
import { metaGet } from "./graph-client"

/**
 * Conta dona do anúncio que gerou o clique (ZC-100). O número pode receber anúncios de várias contas: sem a Meta
 * confirmar que o anúncio é da conta do vínculo, nada é enviado. `null` = confirmada.
 */
export async function checkAdvertiser(anuncioId: string | null, contaAnuncios: string, token: string): Promise<DestinationOutcome<"transmissao"> | null> {
    const blocked = (impedimento: "anunciante_nao_comprovado" | "anunciante_divergente"): DestinationOutcome<"transmissao"> => ({ tipo: "concluido", modo: "transmissao", situacao: "bloqueado", impedimentos: [impedimento] })
    if (!anuncioId || !/^\d+$/.test(anuncioId)) return blocked("anunciante_nao_comprovado")
    const response = await metaGet(`${anuncioId}?fields=id,account_id`, token)
    if (!response.ok) {
        if (response.falha === "credencial") return { tipo: "falha", definitiva: true, motivo: "credencial_invalida" }
        if (response.falha === "limite") return { tipo: "falha", definitiva: false, motivo: "limite", esperarMs: response.esperarMs }
        // É só leitura: nada foi enviado, então repetir é seguro mesmo sem resposta.
        if (response.falha === "rede" || response.falha === "ambiguo") return { tipo: "falha", definitiva: false, motivo: "rede", esperarMs: response.esperarMs }
        return blocked("anunciante_nao_comprovado")
    }
    const { id, account_id: account } = response.data
    if (String(id) !== anuncioId || (typeof account !== "string" && typeof account !== "number")) return blocked("anunciante_nao_comprovado")
    return String(account).replace(/^act_/, "") === contaAnuncios ? null : blocked("anunciante_divergente")
}
