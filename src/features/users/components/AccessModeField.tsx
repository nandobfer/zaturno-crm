"use client"

import { useEffect } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Alert } from "@/components/zaturno/alert"
import { Field } from "@/components/crm/field"
import { OptionTabs } from "@/components/crm/option-tabs"
import type { AccessMode } from "@/features/auth/schemas"

/** Disponibilidade do convite (a mesma de `GET /api/users/invite-availability` e das opções da empresa). */
export interface InviteAvailabilityView {
    disponivel: boolean
    motivo: string | null
}

interface AccessModeFieldProps {
    id: string
    value: AccessMode
    onChange: (value: AccessMode) => void
    /** `undefined` enquanto carrega. */
    availability: InviteAvailabilityView | undefined
    /** Rótulo da opção com senha ("Definir senha inicial" ou, no lote, "Senha temporária"). */
    passwordLabel?: string
    /** Texto do aviso no modo senha. */
    passwordHint: string
}

export const INVITE_OPTION_LABEL = "Enviar convite por e-mail"

/** Falha ao conferir o convite: a tela segue com a senha, com o motivo visível. */
export const INVITE_CHECK_FAILED: InviteAvailabilityView = {
    disponivel: false,
    motivo: "Não foi possível conferir o convite por e-mail agora. Cadastre com senha ou tente de novo mais tarde.",
}
const INVITE_HINT = "A pessoa recebe um e-mail com o link para definir a própria senha (validade e textos em Integrações › Autenticação › Convite por e-mail). Se o e-mail não sair, use “Reenviar convite” na lista."

/**
 * Como a pessoa cadastrada vai entrar (ZC-82): convite por e-mail ou senha definida por quem cadastra. Convite
 * indisponível fica desabilitado, com o motivo visível, e a escolha cai em senha.
 */
export function AccessModeField({ id, value, onChange, availability, passwordLabel = "Definir senha inicial", passwordHint }: AccessModeFieldProps) {
    const unavailable = availability !== undefined && !availability.disponivel
    useEffect(() => {
        if (unavailable && value === "convite") onChange("senha")
    }, [unavailable, value, onChange])

    return (
        <div className="space-y-3">
            <Field id={id} label="Acesso" required>
                <OptionTabs
                    id={id}
                    aria-label="Como a pessoa vai entrar"
                    value={value}
                    onChange={onChange}
                    options={[
                        { value: "convite", label: INVITE_OPTION_LABEL, disabled: availability === undefined || unavailable, title: unavailable ? (availability?.motivo ?? undefined) : undefined },
                        { value: "senha", label: passwordLabel },
                    ]}
                />
            </Field>
            <AnimatePresence initial={false}>
                {unavailable && (
                    <motion.div key="indisponivel" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
                        <Alert appearance="warning" title="Convite por e-mail indisponível">
                            {availability?.motivo ?? "O convite por e-mail não está disponível."}
                        </Alert>
                    </motion.div>
                )}
            </AnimatePresence>
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={value} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
                    <Alert appearance="information" title="Acesso">
                        {value === "convite" ? INVITE_HINT : passwordHint}
                    </Alert>
                </motion.div>
            </AnimatePresence>
        </div>
    )
}

