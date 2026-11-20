import type { NextRequest } from "next/server"
import { ok } from "@/lib/api/responses"
import { guardInbound } from "@/features/data-sources/inbound/inbound-route"
import { INBOUND_ENTITIES } from "@/features/data-sources/schemas"
import { getEntitySource } from "@/features/data-sources/services/data-source-service"
import { sourceCustomFields } from "@/features/data-sources/engine/custom-fields"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { listPaymentConditions } from "@/features/products/services/payment-condition-service"

export const runtime = "nodejs"

/**
 * GET /api/entrada/v1/{slug}/status — confere o token: o que ele pode enviar, se a API é a fonte de cada
 * entidade, os campos personalizados que a fonte preenche (chave, tipo, opções e casas decimais do número) para `campos` do cliente
 * e, para produtos, as condições de pagamento ativas (chaves de `precos[].valores`) e os campos de produto.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ slug: string }> }) {
    const { slug } = await context.params
    const guard = await guardInbound(req, slug)
    if (!guard.ok) return guard.response
    const entidades = await Promise.all(
        INBOUND_ENTITIES.map(async (entidade) => ({
            entidade,
            permitida: guard.token.entidades.includes(entidade),
            recebePelaApi: (await getEntitySource(guard.companyId, entidade))?.conector === "api",
        })),
    )
    // `casasDecimais` só nos campos número (inteiro ou decimal): diz se a API aceita casas decimais no valor.
    const fieldInfo = ({ chave, rotulo, tipo, opcoes, casasDecimais }: { chave: string; rotulo: string; tipo: string; opcoes: string[]; casasDecimais: string | null }) => ({ chave, rotulo, tipo, opcoes, ...(casasDecimais ? { casasDecimais } : {}) })
    const campos = (await sourceCustomFields(guard.companyId)).map(fieldInfo)
    const camposProdutos = (await getActiveCustomFields(guard.companyId, "produtos")).map(fieldInfo)
    const condicoes = (await listPaymentConditions(guard.companyId)).filter((item) => !item.arquivado).map(({ chave, rotulo, parcelas, valorInformado }) => ({ chave, rotulo, parcelas, valorInformado }))
    return ok({ empresa: slug, token: guard.token.prefixo, entidades, campos, camposProdutos, condicoes })
}
