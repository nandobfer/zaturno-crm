import { toast } from "sonner"

/** Resultado do envio de um convite (ZC-82), como as telas de usuários recebem. */
export interface InviteFeedback {
    enviado: boolean
    motivo: string | null
}

/**
 * Toast do envio do convite: sucesso com `ok`; falha como aviso (a conta continua criada) com o motivo e o caminho para
 * reenviar.
 */
export function inviteResultToast(result: InviteFeedback, ok: string, failed = "O convite não foi enviado"): void {
    if (result.enviado) {
        toast.success(ok)
        return
    }
    toast.warning(failed, { description: `${result.motivo ?? "Tente reenviar."} Use “Reenviar convite” na lista de usuários.` })
}
