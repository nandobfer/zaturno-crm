import * as auth from "@nandobfer/integracoes/auth/server"
import { logger } from "@/lib/logger"

/**
 * Convite por e-mail e confirmação de cadastro (ZC-82) para os fluxos do CRM que criam contas: o envio é do módulo
 * Autenticação da central (`sendInvite`/`sendSignupConfirmation`, que nunca lançam por falha de envio e auditam
 * `ENVIAR_CONVITE`/`ENVIAR_CONFIRMACAO_CADASTRO`). Aqui ficam só a leitura da disponibilidade, o resultado em pt-BR para
 * a tela e os envios em segundo plano (lote e confirmação), no próprio processo, com tratamento de erro.
 */

/** A central (e o módulo com as injeções do CRM) sobe no primeiro uso, uma vez (os envios do lote são simultâneos). */
let loading: Promise<unknown> | null = null
const ready = () => (loading ??= import("@/lib/integrations/runtime"))

export interface InviteAvailabilityDto {
    disponivel: boolean
    /** Motivo legível quando indisponível (desligado, e-mail e senha desligado, SMTP sem host ou sem URL pública). */
    motivo: string | null
}

export const INVITE_NOT_CONFIGURED_MESSAGE = "O convite por e-mail não está disponível: o endereço público do CRM (NEXT_PUBLIC_APP_URL) não está configurado."
const INVITE_READ_ERROR = "Não foi possível conferir o convite por e-mail agora. Tente novamente."

/** O convite pode sair agora? Nunca lança. */
export async function inviteAvailability(): Promise<InviteAvailabilityDto> {
    try {
        await ready()
        if (!auth.isInviteConfigured()) return { disponivel: false, motivo: INVITE_NOT_CONFIGURED_MESSAGE }
        const availability = await auth.getInviteAvailability()
        return availability.available ? { disponivel: true, motivo: null } : { disponivel: false, motivo: auth.inviteUnavailableMessage(availability.reason) }
    } catch (error) {
        logger.error({ err: error }, "[auth] Disponibilidade do convite indisponível")
        return { disponivel: false, motivo: INVITE_READ_ERROR }
    }
}

export interface InviteResultDto {
    enviado: boolean
    /** Por que o convite não saiu (a conta continua criada; dá para reenviar). */
    motivo: string | null
}

export interface Inviter {
    userId: string
    nome?: string | null
}

/** Envia (ou reenvia) o convite de uma conta sem senha. Nunca lança: falha vira `{ enviado: false, motivo }`. */
export async function inviteAccount(accountId: string, inviter: Inviter): Promise<InviteResultDto> {
    try {
        await ready()
        if (!auth.isInviteConfigured()) return { enviado: false, motivo: INVITE_NOT_CONFIGURED_MESSAGE }
        const result = await auth.sendInvite({ accountId, invitedBy: inviter.userId, invitedByName: inviter.nome ?? null })
        return result.sent ? { enviado: true, motivo: null } : { enviado: false, motivo: result.reason }
    } catch (error) {
        logger.error({ err: error, accountId }, "[auth] Falha ao enviar o convite")
        return { enviado: false, motivo: "Não foi possível enviar o convite agora. Tente reenviar." }
    }
}

/** Envios simultâneos do lote (o SMTP recebe poucos por vez). */
const BATCH_CONCURRENCY = 3

/**
 * Convites do cadastro em lote em segundo plano (até 200 contas não cabem numa requisição): dispara e devolve na hora.
 * Falha de um não para os outros; quem não recebeu fica "Aguardando definir senha", com "Reenviar convite".
 */
export function inviteAccountsInBackground(accountIds: readonly string[], inviter: Inviter): Promise<void> {
    return runLimited(accountIds, async (id) => {
        const result = await inviteAccount(id, inviter)
        if (!result.enviado) logger.warn({ accountId: id, motivo: result.motivo }, "[auth] Convite do lote não enviado")
    }).catch((error) => logger.error({ err: error }, "[auth] Falha nos convites do lote"))
}

/** Envios do lote com poucos por vez (`BATCH_CONCURRENCY`): o SMTP não recebe 200 conexões de uma vez. */
async function runLimited<T>(items: readonly T[], send: (item: T) => Promise<void>): Promise<void> {
    const queue = [...items]
    const worker = async () => {
        for (let item = queue.shift(); item !== undefined; item = queue.shift()) await send(item)
    }
    await Promise.all(Array.from({ length: Math.min(BATCH_CONCURRENCY, queue.length) }, worker))
}

export interface CreatedAccount {
    accountId: string
    nome: string
    email: string
    /** Quem criou (administração); ausente no autocadastro e no Google. */
    actorId?: string | null
}

/**
 * Confirmação de cadastro de uma conta nova (autocadastro, primeiro login com Google e conta criada pela administração
 * com senha), em segundo plano: o cadastro não espera o SMTP e nunca falha por causa do e-mail.
 */
export function notifyAccountCreated(account: CreatedAccount): Promise<void> {
    return (async () => {
        await ready()
        if (!auth.isSignupEmailConfigured()) return
        const result = await auth.sendSignupConfirmation({ accountId: account.accountId, name: account.nome, email: account.email, actorId: account.actorId ?? null })
        if (!result.sent) logger.warn({ accountId: account.accountId, motivo: result.reason }, "[auth] Confirmação de cadastro não enviada")
    })().catch((error) => logger.error({ err: error, accountId: account.accountId }, "[auth] Falha na confirmação de cadastro"))
}

/**
 * Confirmações de cadastro do lote com senha temporária, em segundo plano e com poucos envios por vez (como os convites
 * do lote): disparada depois de criar as contas, sem segurar a resposta.
 */
export function notifyAccountsCreatedInBackground(accounts: readonly CreatedAccount[]): Promise<void> {
    return runLimited(accounts, notifyAccountCreated).catch((error) => logger.error({ err: error }, "[auth] Falha nas confirmações do lote"))
}
