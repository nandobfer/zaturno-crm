import { CHANGE_STATUSES, EDITABLE_STATUSES, SELF_APPROVAL_MIN, type CampaignStatus } from "../constants"

/**
 * Ciclo de vida (FR-048–FR-050), validado no servidor:
 *   rascunho ─submeter─► aguardando_aprovacao ─aprovar─► agendada
 *     (quem criou ou submeteu também aprova — autoaprovação — com justificativa obrigatória)
 *   aguardando ─devolver (observação ≥ 5)─► rascunho ; aguardando ─retirar (quem submeteu)─► rascunho
 *   agendada ─iniciar agora─► em_disparo
 *   agendada | em_disparo ─pausar─► pausada ─retomar─► em_disparo (ou agendada, se ainda não começou)
 *   agendada | em_disparo | pausada ─concluir envios─► concluida ; ─abortar─► abortada
 * `concluida` = envios terminados: a campanha segue "Ativa" até a data fim do período (situação exibida).
 * Aprovar e as ações de disparo (iniciar, pausar, retomar, concluir, abortar) estão em desenvolvimento
 * junto com o disparo pelo WhatsApp: o servidor recusa com 409 `WHATSAPP_IN_DEVELOPMENT`.
 */

export type CampaignAction = "submit" | "approve" | "return" | "withdraw" | "start" | "pause" | "resume" | "complete" | "abort"

/** Ações de disparo (o status final vem do canal de envio). */
export const DISPATCH_ACTIONS: readonly CampaignAction[] = ["start", "pause", "resume", "complete", "abort"]
export type DispatchAction = "start" | "pause" | "resume" | "complete" | "abort"

const FROM: Record<CampaignAction, CampaignStatus[]> = {
    submit: ["rascunho"],
    approve: ["aguardando_aprovacao"],
    return: ["aguardando_aprovacao"],
    withdraw: ["aguardando_aprovacao"],
    start: ["agendada"],
    pause: ["agendada", "em_disparo"],
    resume: ["pausada"],
    complete: ["agendada", "em_disparo", "pausada"],
    abort: ["agendada", "em_disparo", "pausada"],
}

const TO: Partial<Record<CampaignAction, CampaignStatus>> = {
    submit: "aguardando_aprovacao",
    approve: "agendada",
    return: "rascunho",
    withdraw: "rascunho",
    pause: "pausada",
    complete: "concluida",
    abort: "abortada",
}

export interface ActionContext {
    status: CampaignStatus
    userId: string
    submetidaPor: string | null
    observacao?: string | null
    /** Id da conta (`authId`) de quem age e de quem criou a campanha (autoaprovação). */
    authId?: string | null
    criadaPor?: string | null
    justificativa?: string | null
}

export type ActionResult = { ok: true; to: CampaignStatus | null; autoaprovacao?: boolean } | { ok: false; status: number; code: string; message: string }

export const allowedFrom = (action: CampaignAction): readonly CampaignStatus[] => FROM[action]
export const isDispatchAction = (action: CampaignAction): action is DispatchAction => DISPATCH_ACTIONS.includes(action)

/** Quem criou ou submeteu a campanha: aprovar é autoaprovação (pede confirmação e justificativa). */
export function isSelfApproval(ctx: Pick<ActionContext, "userId" | "submetidaPor" | "authId" | "criadaPor">): boolean {
    return ctx.submetidaPor === ctx.userId || Boolean(ctx.authId && ctx.criadaPor && ctx.authId === ctx.criadaPor)
}

export function checkCampaignAction(action: CampaignAction, ctx: ActionContext): ActionResult {
    if (!FROM[action].includes(ctx.status)) return { ok: false, status: 409, code: "INVALID_STATUS", message: "Ação não permitida no status atual da campanha." }
    if (action === "approve" && isSelfApproval(ctx)) {
        if ((ctx.justificativa ?? "").trim().length < SELF_APPROVAL_MIN) {
            return { ok: false, status: 400, code: "JUSTIFICATION_REQUIRED", message: `Você criou esta campanha: informe a justificativa da autoaprovação (ao menos ${SELF_APPROVAL_MIN} caracteres).` }
        }
        return { ok: true, to: "agendada", autoaprovacao: true }
    }
    if (action === "return" && (ctx.observacao ?? "").trim().length < 5) {
        return { ok: false, status: 400, code: "OBSERVATION_REQUIRED", message: "Informe uma observação com ao menos 5 caracteres." }
    }
    if (action === "withdraw" && ctx.submetidaPor !== ctx.userId) {
        return { ok: false, status: 403, code: "NOT_SUBMITTER", message: "Só quem submeteu pode retirar a campanha da aprovação." }
    }
    // Iniciar e retomar: o status final vem do canal de envio (agendada/em_disparo).
    return { ok: true, to: TO[action] ?? null }
}

export const canEditCampaign = (status: CampaignStatus) => EDITABLE_STATUSES.includes(status)

/**
 * Como a campanha abre para quem tem `campaigns.edit` (#293): `completo` edita tudo (Rascunho, Agendada e,
 * para quem submeteu, Aguardando aprovação); `alteracao` edita só os campos liberados e envia a alteração
 * para aprovação (Em envio, Pausada e Ativa, sem outra alteração pendente); `leitura` não edita.
 */
export type CampaignEditMode = "completo" | "alteracao" | "leitura"

export interface EditModeInput {
    /** Situação exibida (`ativa` vem de `concluida` com o período vigente). */
    status: CampaignStatus
    userId: string
    submetidaPor: string | null
    alteracaoPendente: boolean
}

export function campaignEditMode({ status, userId, submetidaPor, alteracaoPendente }: EditModeInput): CampaignEditMode {
    if (canEditCampaign(status)) return "completo"
    if (status === "aguardando_aprovacao") return submetidaPor === userId ? "completo" : "leitura"
    if (CHANGE_STATUSES.includes(status)) return alteracaoPendente ? "leitura" : "alteracao"
    return "leitura"
}

export const PENDING_CHANGE_NOTICE = "Esta campanha tem uma alteração aguardando aprovação."

export function editBlockedReason(input: EditModeInput): string | null {
    if (campaignEditMode(input) !== "leitura") return null
    if (input.status === "aguardando_aprovacao") return "Campanha em aprovação: só quem a enviou para aprovação pode editá-la."
    if (input.alteracaoPendente) return PENDING_CHANGE_NOTICE
    return "O conteúdo fica congelado a partir do início do disparo."
}

/** Ações da alteração de campanha em andamento (#293). */
export type ChangeAction = "submit" | "approve" | "return" | "withdraw"

export interface ChangeActionContext extends EditModeInput {
    /** Quem enviou a alteração pendente (`null` sem alteração). */
    enviadaPor: string | null
    observacao?: string | null
    justificativa?: string | null
}

export type ChangeActionResult = { ok: true; autoaprovacao?: boolean } | { ok: false; status: number; code: string; message: string }

/** Mesmas regras da aprovação da campanha: devolver com observação, autoaprovar com justificativa, retirar só quem enviou. */
export function checkChangeAction(action: ChangeAction, ctx: ChangeActionContext): ChangeActionResult {
    if (!CHANGE_STATUSES.includes(ctx.status)) return { ok: false, status: 409, code: "INVALID_STATUS", message: "Só campanhas Em envio, Pausadas ou Ativas aceitam alteração." }
    if (action === "submit") {
        if (ctx.alteracaoPendente) return { ok: false, status: 409, code: "CHANGE_PENDING", message: PENDING_CHANGE_NOTICE }
        return { ok: true }
    }
    if (!ctx.alteracaoPendente || !ctx.enviadaPor) return { ok: false, status: 409, code: "NO_PENDING_CHANGE", message: "A campanha não tem alteração aguardando aprovação." }
    if (action === "withdraw" && ctx.enviadaPor !== ctx.userId) return { ok: false, status: 403, code: "NOT_SUBMITTER", message: "Só quem enviou a alteração pode retirá-la." }
    if (action === "return" && (ctx.observacao ?? "").trim().length < 5) return { ok: false, status: 400, code: "OBSERVATION_REQUIRED", message: "Informe uma observação com ao menos 5 caracteres." }
    if (action === "approve" && ctx.enviadaPor === ctx.userId) {
        if ((ctx.justificativa ?? "").trim().length < SELF_APPROVAL_MIN) {
            return { ok: false, status: 400, code: "JUSTIFICATION_REQUIRED", message: `Você enviou esta alteração: informe a justificativa da autoaprovação (ao menos ${SELF_APPROVAL_MIN} caracteres).` }
        }
        return { ok: true, autoaprovacao: true }
    }
    return { ok: true }
}
