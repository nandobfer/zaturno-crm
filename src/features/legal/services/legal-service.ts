import * as termos from "@nandobfer/integracoes/termos/server"
import type { AuthContext } from "@/lib/auth/context"
import { currentLegalVersion } from "@/lib/auth/terms"
import type { LegalPublishInput } from "../schemas"
import type { LegalOverviewDto, LegalVersionDto, MyLegalDto } from "../types"

/**
 * Termos de uso e política de privacidade (integração "Termos e privacidade", ZC-9; cópia das regras do Ciliar) pelo
 * módulo `@nandobfer/integracoes/termos` (ZC-71), com o armazenamento do CRM (`./module.ts`). Recurso GLOBAL da
 * plataforma, sem empresa. Cada publicação gera uma versão imutável; a partir dela todo usuário (inclusive quem
 * publicou) precisa aceitar a nova versão para usar o app. O aceite é sempre do usuário REAL.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

/** A central (e o módulo com as injeções do CRM) sobe no primeiro uso. */
const ready = () => import("@/lib/integrations/runtime")

export async function getLegalVersion(versao: number): Promise<LegalVersionDto | null> {
    await ready()
    return termos.getLegalVersion(versao)
}

/** Versão vigente (texto completo) ou `null` sem publicação. Pública: `/termos` e `/privacidade`. */
export async function getCurrentLegal(): Promise<LegalVersionDto | null> {
    await ready()
    return termos.getCurrentLegal()
}

/** Vigente + histórico (as 200 últimas), para o card da integração. */
export async function getLegalOverview(): Promise<LegalOverviewDto> {
    await ready()
    return termos.getLegalOverview()
}

/**
 * Publica uma nova versão (imutável): 400 com textos iguais aos da vigente; 409 `VERSION_CONFLICT` quando outra
 * publicação ganhou; com `opcoes.expectedCurrent`, 409 `LEGAL_BASE_CHANGED` quando a vigente não é mais a base (nada é
 * gravado). A origem em `opcoes.audit` vai só para a auditoria (lib v0.23.0).
 */
export async function publishLegalVersion(input: Required<LegalPublishInput>, actor: Actor, opcoes: termos.LegalPublishOptions = {}): Promise<{ versao: number }> {
    await ready()
    return termos.publishLegalVersion(input, actor.userId, opcoes)
}

/** Situação do usuário REAL diante da versão vigente. */
export async function getMyLegal(auth: Pick<AuthContext, "userId">): Promise<MyLegalDto> {
    await ready()
    return termos.getMyLegal(auth.userId)
}

/** Registra o aceite da versão vigente pelo usuário REAL (nunca o alvo de uma simulação). 409 se não for a vigente. */
export async function acceptLegal(versao: number, auth: Actor): Promise<{ versao: number; aceitoEm: string }> {
    await ready()
    return termos.acceptLegal(versao, auth.userId, await currentLegalVersion({ fresh: true }))
}
