import { fail, ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { lookupCep } from "@/lib/cep"

/** GET /api/cep/{cep} — logradouro, bairro, cidade e UF do CEP (qualquer usuário autenticado). */
export const GET = withAuthRoute<{ cep: string }>(async ({ params }) => {
    const cep = params.cep.replace(/\D/g, "")
    if (cep.length !== 8) return fail(400, "CEP inválido: informe os 8 dígitos", "INVALID_CEP")
    const address = await lookupCep(cep)
    return address ? ok(address) : fail(404, "CEP não encontrado: confira o número ou preencha o endereço", "CEP_NOT_FOUND")
})
