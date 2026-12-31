import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import { encryptSecret, isSecretBoxConfigured } from "@/lib/crypto/secretBox"

/** Regras comuns aos vínculos com a Meta (ZC-99 e ZC-100): revisão, credencial, confirmação e vigência dos mapeamentos. */

export const connectionConflict = () => new DomainError(409, "O vínculo foi alterado por outra pessoa. Recarregue e tente de novo.", "META_CONNECTION_CONFLICT")
export const activationNotConfirmed = () => new DomainError(403, "Confirme a ativação de novo.", "ACTIVATION_NOT_CONFIRMED")
export const isDuplicated = (error: unknown) => (error as { code?: number }).code === 11000

export function assertRevision(doc: { revisao: number }, revisao: number): void {
    if (doc.revisao !== revisao) throw connectionConflict()
}

/** A confirmação ainda pendente, desta revisão e dentro do prazo pelo relógio do banco, quando ele avalia a gravação que a consome. */
export const usableProof = (prova: string, revisao: number) => ({ "confirmacaoAtivacao.hash": prova, "confirmacaoAtivacao.revisao": revisao, $expr: { $gt: ["$confirmacaoAtivacao.expiraEm", "$$NOW"] } })

export function sealCredential(value: string) {
    if (!isSecretBoxConfigured()) throw new DomainError(409, "O servidor não está pronto para guardar credenciais. Fale com o suporte.", "ENCRYPTION_KEY_MISSING")
    return encryptSecret(value)
}

export interface EventMapping<Event extends string> {
    eventoMeta: Event
    definitionId: Types.ObjectId
    desde: Date
    ate: Date | null
}

export const activeMappings = <T extends { ate: Date | null }>(mappings: readonly T[]) => mappings.filter((item) => !item.ate)

/** Quem sai ganha fim; quem entra vale a partir de agora. O que continua mantém a vigência. */
export function nextMappings<Event extends string>(current: ReadonlyArray<EventMapping<Event>>, wanted: ReadonlyArray<{ eventoMeta: Event; eventoId: string }>, now: Date): EventMapping<Event>[] {
    const key = (eventoMeta: Event, id: unknown) => `${eventoMeta}:${String(id)}`
    const keep = new Set(wanted.map((item) => key(item.eventoMeta, item.eventoId)))
    const active = new Set(activeMappings(current).map((item) => key(item.eventoMeta, item.definitionId)))
    return [
        ...current.map((item) => (item.ate || keep.has(key(item.eventoMeta, item.definitionId)) ? item : { ...item, ate: now })),
        ...wanted.filter((item) => !active.has(key(item.eventoMeta, item.eventoId))).map((item) => ({ eventoMeta: item.eventoMeta, definitionId: new Types.ObjectId(item.eventoId), desde: now, ate: null })),
    ]
}
