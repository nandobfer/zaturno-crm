import { dbConnect } from "@/lib/db"
import { LegalVersion } from "@/lib/db/models/LegalVersion"
import type { AuthContext } from "./context"
import { AuthorizationError } from "./errors"

/**
 * Aceite obrigatório dos termos de uso e da política de privacidade (ZC-9). Publicada uma versão na integração
 * "Termos e privacidade", toda API autenticada responde 403 `TERMS_ACCEPTANCE_REQUIRED` até o usuário REAL aceitar a
 * versão vigente: os wrappers `withAuthRoute`/`withCompanyRoute`, as guardas `requirePermission`/`requireAnyPermission`/
 * `requireAdministrator` (rotas de integrações) e a autorização de canais do Pusher (`/api/pusher/auth`). As telas do
 * app mostram o aceite no lugar do conteúdo. Ficam de fora só as rotas da própria conta que a tela de aceite usa
 * (`allowPendingTerms`).
 *
 * Nos testes, `__tests__/setup.ts` troca este módulo por um mundo "termos publicados e aceitos"; os testes do aceite
 * usam o módulo real.
 */

export const TERMS_ACCEPTANCE_REQUIRED_CODE = "TERMS_ACCEPTANCE_REQUIRED"
export const TERMS_ACCEPTANCE_REQUIRED_MESSAGE = "Aceite os termos de uso e a política de privacidade para continuar."

/** Por quanto tempo cada processo reaproveita a versão vigente lida (consultada em cada requisição autenticada). */
export const LEGAL_VERSION_TTL_MS = 10_000

let cached: { versao: number; at: number } | null = null

/** Esquece a versão guardada (publicação neste processo; testes). */
export function resetLegalVersionCache(): void {
    cached = null
}

/** Versão vigente (0 = nenhuma publicada). `fresh` ignora o cache (publicar, aceitar, cadastrar). */
export async function currentLegalVersion({ fresh = false }: { fresh?: boolean } = {}): Promise<number> {
    if (!fresh && cached && Date.now() - cached.at < LEGAL_VERSION_TTL_MS) return cached.versao
    await dbConnect()
    const latest = await LegalVersion.findOne().sort({ versao: -1 }).select({ versao: 1 }).lean()
    const versao = latest?.versao ?? 0
    cached = { versao, at: Date.now() }
    return versao
}

/** A pessoa logada (perfil real: `auth.user` nunca é simulado) ainda precisa aceitar a versão vigente? */
export async function isTermsAcceptancePending(auth: Pick<AuthContext, "user">): Promise<boolean> {
    const versao = await currentLegalVersion()
    return versao > 0 && (auth.user.aceiteTermosVersao ?? null) !== versao
}

/** @throws {AuthorizationError} 403 `TERMS_ACCEPTANCE_REQUIRED` com aceite pendente. */
export async function assertTermsAccepted(auth: Pick<AuthContext, "user">): Promise<void> {
    if (await isTermsAcceptancePending(auth)) throw new AuthorizationError(403, TERMS_ACCEPTANCE_REQUIRED_MESSAGE, [], TERMS_ACCEPTANCE_REQUIRED_CODE)
}
