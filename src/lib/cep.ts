import { z } from "zod"
import { DomainError } from "@/lib/auth/company-route"
import { getIntegrationConfig } from "@/lib/integrations/config"
import { loggerFor } from "@/lib/logger"

/**
 * Consulta de CEP pelo servidor num provedor no formato do ViaCEP. A URL vem da integração
 * "Consulta de CEP" (Administração → Integrações; `.env` legado `CEP_API_URL`); sem ela a busca
 * fica desligada e o endereço é preenchido à mão.
 * ponytail: um provedor só; acrescentar um segundo (BrasilAPI) se o ViaCEP falhar com frequência.
 */
const TIMEOUT_MS = 5000

export interface CepAddress {
    cep: string
    logradouro: string
    bairro: string
    cidade: string
    uf: string
}

const viaCepSchema = z.object({
    logradouro: z.string().optional().default(""),
    bairro: z.string().optional().default(""),
    localidade: z.string().optional().default(""),
    uf: z.string().optional().default(""),
    erro: z.union([z.boolean(), z.string()]).optional(),
})

const notConfigured = () => new DomainError(503, "Busca de CEP não configurada. Preencha o endereço manualmente.", "CEP_NOT_CONFIGURED")
const unavailable = () => new DomainError(502, "Não foi possível consultar o CEP agora. Preencha o endereço manualmente.", "CEP_UNAVAILABLE")

/** Endereço do CEP (8 dígitos) ou `null` quando o CEP não existe. */
export async function lookupCep(cep: string): Promise<CepAddress | null> {
    const base = (await getIntegrationConfig("cep")).url?.replace(/\/+$/, "")
    if (!base) throw notConfigured()
    let response: Response
    try {
        // CEP muda raramente: o Next guarda a resposta por um dia.
        response = await fetch(`${base}/${cep}/json/`, { signal: AbortSignal.timeout(TIMEOUT_MS), next: { revalidate: 86_400 } })
    } catch (error) {
        loggerFor({}).warn({ err: error }, "[cep] Falha ao consultar o CEP")
        throw unavailable()
    }
    if (response.status === 400 || response.status === 404) return null
    if (!response.ok) {
        loggerFor({}).warn({ status: response.status }, "[cep] Provedor de CEP respondeu com erro")
        throw unavailable()
    }
    const parsed = viaCepSchema.safeParse(await response.json().catch(() => null))
    if (!parsed.success) throw unavailable()
    if (parsed.data.erro) return null
    const { logradouro, bairro, localidade, uf } = parsed.data
    return { cep, logradouro: logradouro.trim(), bairro: bairro.trim(), cidade: localidade.trim(), uf: uf.trim().toUpperCase() }
}
