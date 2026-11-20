"use client"

import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Label } from "@/components/zaturno/field"
import { cn } from "@/lib/zaturno/utils"

/**
 * Padrão único de erro dos formulários (#76): borda vermelha no controle (`aria-invalid`), mensagem
 * animada logo abaixo, ligada ao controle por `aria-describedby`, e foco no primeiro erro
 * (`focusFirstError`). Cores pelos tokens de perigo do DS (#191).
 */

/** Borda vermelha dos controles base (`Input`, `Textarea`, `SelectTrigger`...) com `aria-invalid`. */
export const INVALID_CONTROL =
    "aria-invalid:border-danger aria-invalid:focus-visible:ring-[var(--sp-border-danger)] aria-invalid:focus:ring-[var(--sp-border-danger)]"

/** Contorno vermelho de um grupo sem controle nativo (chips, listas, seletores) com pendência. */
export const INVALID_RING = "ring-1 ring-[var(--sp-border-danger)] ring-offset-4 ring-offset-[var(--sp-elevation-surface-raised)]"

/** Rótulo de hoje (14px, peso 500, sem entrelinha) sobre o `Label` do DS. */
const LABEL_CLASS = "text-body font-medium leading-none text-default peer-disabled:cursor-not-allowed peer-disabled:opacity-70"

interface FieldContextValue {
    id: string
    invalid: boolean
    describedBy: string | undefined
}

const FieldContext = React.createContext<FieldContextValue | null>(null)

export const fieldMessageId = (id: string) => `${id}-erro`
export const fieldHintId = (id: string) => `${id}-dica`

/**
 * Props de acessibilidade que o controle herda do `Field` em volta: só o controle com o MESMO `id`
 * do rótulo (`htmlFor`) herda — buscas dentro de popovers e outros controles do grupo ficam como
 * estão. O que o próprio controle recebe por props prevalece.
 */
export function useFieldControl<P extends { id?: string; "aria-invalid"?: React.AriaAttributes["aria-invalid"]; "aria-describedby"?: string }>(props: P): P {
    const field = React.useContext(FieldContext)
    if (!field || !props.id || props.id !== field.id) return props
    const describedBy = [props["aria-describedby"], field.describedBy].filter(Boolean).join(" ") || undefined
    return {
        ...props,
        // Inválido se o campo ou o próprio controle disser que é (um `false` do controle não apaga o erro do campo).
        "aria-invalid": field.invalid || props["aria-invalid"] === true || props["aria-invalid"] === "true" ? true : props["aria-invalid"],
        "aria-describedby": describedBy,
    }
}

/** Mensagem de erro do campo (pt-BR), em vermelho e com entrada/saída animadas. */
export function FieldMessage({ id, message, className }: { id?: string; message?: string | null; className?: string }) {
    return (
        <AnimatePresence initial={false}>
            {message && (
                <motion.p
                    key="erro"
                    id={id}
                    role="alert"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className={cn("text-body-small text-danger", className)}
                >
                    {message}
                </motion.p>
            )}
        </AnimatePresence>
    )
}

interface FieldProps {
    /** `id` do controle: o rótulo aponta para ele e só ele herda `aria-invalid`/`aria-describedby`. */
    id: string
    label?: React.ReactNode
    error?: string | null
    /** Dica abaixo do campo (some enquanto há erro). */
    hint?: React.ReactNode
    /** Asterisco de obrigatório no rótulo (só visual, como o `TextField` do DS). */
    required?: boolean
    className?: string
    labelClassName?: string
    children: React.ReactNode
}

/**
 * Rótulo + controle + dica/erro. O controle com o mesmo `id` fica marcado como inválido (borda
 * vermelha) e o leitor de tela lê o rótulo, o estado inválido e a mensagem.
 */
export function Field({ id, label, error, hint, required, className, labelClassName, children }: FieldProps) {
    const invalid = Boolean(error)
    const describedBy = invalid ? fieldMessageId(id) : hint ? fieldHintId(id) : undefined
    const value = React.useMemo(() => ({ id, invalid, describedBy }), [id, invalid, describedBy])
    return (
        <FieldContext.Provider value={value}>
            <div className={cn("space-y-1.5", className)} data-invalid={invalid ? "true" : undefined}>
                {label !== undefined && (
                    <Label htmlFor={id} isRequired={required} className={cn(LABEL_CLASS, labelClassName)}>
                        {label}
                    </Label>
                )}
                {children}
                <FieldMessage id={fieldMessageId(id)} message={error} />
                {!invalid && hint ? (
                    <p id={fieldHintId(id)} className="text-body-small text-subtlest">
                        {hint}
                    </p>
                ) : null}
            </div>
        </FieldContext.Provider>
    )
}
