import { getCurrentLandingContent, getLandingOverview as getModuleOverview, getLandingVersion as getModuleVersion, publishLandingVersion as publishModuleVersion } from "@nandobfer/integracoes/landing/server"
import type { AuthContext } from "@/lib/auth/context"
import type { LandingContent } from "../schemas"
import type { LandingOverviewDto, LandingVersionDto } from "../types"
import "./module"

/**
 * Página de apresentação (integração "Landing Page", ZC-14; módulo `/landing` da biblioteca desde a ZC-76). Recurso
 * GLOBAL da plataforma, sem empresa. Cada publicação gera uma versão imutável com o conteúdo inteiro; restaurar uma
 * versão antiga é publicá-la de novo como versão nova. As regras são do módulo; as injeções do CRM, de `./module.ts`.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

/**
 * Conteúdo da página pública: o da versão vigente ou, sem publicação, o de fábrica. NUNCA lança: com o banco fora do
 * ar a página continua no ar, com o conteúdo de fábrica.
 */
export async function getPublicLandingContent(): Promise<LandingContent> {
    return getCurrentLandingContent<LandingContent>()
}

export async function getLandingVersion(versao: number): Promise<LandingVersionDto | null> {
    return getModuleVersion<LandingContent>(versao)
}

/** Vigente + histórico (as 200 últimas), para o card da integração. */
export async function getLandingOverview(): Promise<LandingOverviewDto> {
    return getModuleOverview<LandingContent>()
}

/** Publica uma nova versão (imutável). 400 com o conteúdo igual ao vigente; 409 em corrida. */
export async function publishLandingVersion(input: { conteudo: LandingContent; notas: string }, actor: Actor): Promise<{ versao: number }> {
    return publishModuleVersion(input, actor.userId)
}
