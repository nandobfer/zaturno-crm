"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, Loader2, Phone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import type { EmbeddedSignupState } from "./useEmbeddedSignup"
import { NEW_TAB_MESSAGE, NO_NUMBER_MESSAGE, RESTART_BLOCKED_MESSAGE, RESTART_MESSAGE } from "./useEmbeddedSignup"
import { EmbeddedSignupPinStep } from "./EmbeddedSignupPinStep"
import { EmbeddedSignupResult } from "./EmbeddedSignupResult"
import { EmbeddedSignupSteps, stepMarks } from "./EmbeddedSignupSteps"
import { MetaConnectButton } from "./MetaConnectButton"

interface EmbeddedSignupDialogProps {
    open: boolean
    state: EmbeddedSignupState
    /** O SDK da Meta está pronto para abrir o fluxo. */
    ready: boolean
    /** Por que o fluxo não pode abrir (integração, SDK ou configuração indisponível); `null` = carregando ou pronto. */
    reason: string | null
    onLaunch: () => void
    /** Desiste da tentativa que espera a janela da Meta (callback tardio é descartado). */
    onCancel: () => void
    onStateChange: (state: EmbeddedSignupState) => void
    onClose: () => void
    /** Abre a conexão numa aba nova quando a janela da tentativa anterior não pôde ser identificada. */
    onRestart: () => void
}

function Notice({ message, tone = "warning" }: { message: string; tone?: "warning" | "error" }) {
    return (
        <p
            role={tone === "error" ? "alert" : "status"}
            className={
                tone === "error"
                    ? "flex items-start gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-sm text-destructive"
                    : "flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
            }
        >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {message}
        </p>
    )
}

/**
 * Diálogo do Cadastro incorporado (ZC-81): abre o fluxo da Meta com o botão "Conectar com a Meta", acompanha a conexão (etapas), pede o
 * PIN de duas etapas quando preciso e mostra o número conectado ou a etapa que falhou, com "Tentar de novo".
 */
export function EmbeddedSignupDialog({ open, state, ready, reason, onLaunch, onCancel, onStateChange, onClose, onRestart }: EmbeddedSignupDialogProps) {
    const { isVisible, panelProps } = useDialogPresence(open)
    // Só a conexão no servidor prende o diálogo; esperando a Meta (popup bloqueado ou sem resposta) dá para fechar.
    const busy = state.fase === "conectando"
    if (!isVisible) return null

    const retry = (
        <div className="flex justify-end">
            <MetaConnectButton size="default" onClick={onLaunch} disabled={!ready}>
                Tentar de novo
            </MetaConnectButton>
        </div>
    )

    return (
        <Dialog open={isVisible} onOpenChange={(next) => !next && !busy && onClose()}>
            <DialogContent className="max-w-lg overflow-hidden rounded-2xl p-0">
                <motion.div {...panelProps} className="flex flex-col">
                    <DialogHeader className="border-b px-6 py-4">
                        <DialogTitle className="flex items-center gap-2 text-lg">
                            <Phone className="h-5 w-5 text-primary" aria-hidden /> Conectar com a Meta
                        </DialogTitle>
                        <DialogDescription>Conecte o número do WhatsApp da empresa pelo cadastro da Meta, sem copiar identificadores nem tokens.</DialogDescription>
                    </DialogHeader>
                    <div className="px-6 py-4">
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.div key={state.fase === "cancelado" ? `cancelado:${state.mensagem}` : state.fase} {...tabMotionProps} className="space-y-4">
                                {state.fase === "inicio" && (
                                    <>
                                        <p className="text-sm text-muted-foreground">
                                            A janela da Meta abre no navegador: entre com a conta do Facebook que administra a empresa, escolha a conta do WhatsApp Business e o número e
                                            conceda as permissões. Ao concluir, o Zaturno registra o número e liga o recebimento de mensagens.
                                        </p>
                                        {!ready && reason && <Notice message={reason} />}
                                        <div className="flex justify-end">
                                            <MetaConnectButton size="default" onClick={onLaunch} disabled={!ready} autoFocus />
                                        </div>
                                    </>
                                )}
                                {state.fase === "aguardando_meta" && (
                                    <>
                                        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Conclua o cadastro na janela da Meta.
                                        </p>
                                        <p className="text-xs text-muted-foreground">A janela não abriu? Libere as janelas pop-up deste site, cancele e conecte de novo.</p>
                                        <div className="flex justify-end">
                                            <Button variant="outline" onClick={onCancel}>
                                                Cancelar
                                            </Button>
                                        </div>
                                    </>
                                )}
                                {state.fase === "conectando" && (
                                    <>
                                        <p className="text-sm font-medium" role="status">
                                            Conectando o número…
                                        </p>
                                        <EmbeddedSignupSteps marks={stepMarks("andamento")} skipRegistration={state.coexistencia} />
                                    </>
                                )}
                                {state.fase === "pin" && (
                                    <EmbeddedSignupPinStep
                                        sessaoId={state.sessaoId}
                                        onConnected={(number) => onStateChange({ fase: "concluido", number })}
                                        onFailed={(mensagem, etapa) => onStateChange({ fase: "falha", mensagem, etapa })}
                                        onCancel={() => onStateChange({ fase: "cancelado", mensagem: "A conexão foi cancelada. Nada foi conectado." })}
                                    />
                                )}
                                {state.fase === "concluido" && (
                                    <>
                                        <EmbeddedSignupSteps marks={stepMarks("ok")} skipRegistration={state.number.coexistencia !== null} />
                                        <EmbeddedSignupResult number={state.number} />
                                        <div className="flex justify-end">
                                            <Button onClick={onClose}>Ver números</Button>
                                        </div>
                                    </>
                                )}
                                {state.fase === "falha" && (
                                    <>
                                        {state.etapa && <EmbeddedSignupSteps marks={stepMarks({ falhou: state.etapa })} />}
                                        <Notice message={state.mensagem} tone="error" />
                                        <p className="text-xs text-muted-foreground">Nada foi conectado. Corrija o que a mensagem pede e conecte de novo.</p>
                                        {retry}
                                    </>
                                )}
                                {state.fase === "cancelado" && (
                                    <>
                                        <Notice message={state.mensagem} />
                                        {state.sessaoMeta && (
                                            <p className="text-xs text-muted-foreground">
                                                ID da sessão na Meta (para o suporte): <span className="select-all font-mono">{state.sessaoMeta}</span>
                                            </p>
                                        )}
                                        {retry}
                                    </>
                                )}
                                {state.fase === "reiniciar" && (
                                    <>
                                        <Notice message={RESTART_MESSAGE} />
                                        {state.bloqueada && <Notice message={RESTART_BLOCKED_MESSAGE} tone="error" />}
                                        <div className="flex justify-end">
                                            <Button onClick={onRestart}>Abrir numa nova aba</Button>
                                        </div>
                                    </>
                                )}
                                {state.fase === "nova_aba" && (
                                    <>
                                        <Notice message={NEW_TAB_MESSAGE} />
                                        <div className="flex justify-end">
                                            <Button variant="outline" onClick={onClose}>
                                                Fechar
                                            </Button>
                                        </div>
                                    </>
                                )}
                                {state.fase === "so_waba" && (
                                    <>
                                        <Notice message={NO_NUMBER_MESSAGE} />
                                        {retry}
                                    </>
                                )}
                            </motion.div>
                        </AnimatePresence>
                    </div>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
