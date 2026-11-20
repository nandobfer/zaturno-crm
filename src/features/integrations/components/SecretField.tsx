"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, Eraser, Pencil, Undo2 } from "lucide-react"
import { HelperMessage, Label } from "@/components/zaturno/field"
import { fieldBoxVariants } from "@/components/zaturno/text-field"
import { cn } from "@/lib/zaturno/utils"
import { IconAction } from "./IconAction"
import type { SecretFieldDef } from "@/lib/integrations/catalog"
import type { SecretAction } from "../schemas/integration.schema"
import type { IntegrationSecretStateDto } from "../types"

interface SecretFieldProps {
    field: SecretFieldDef
    state: IntegrationSecretStateDto
    action: SecretAction | undefined
    onChange: (action: SecretAction | undefined) => void
    disabled?: boolean
    encryptionAvailable: boolean
}

const SOURCE_LABEL: Record<IntegrationSecretStateDto["source"], string> = {
    db: "Configurado",
    env: "Configurado no .env",
    none: "Não configurado",
}

/**
 * Campo privado somente-escrita: o valor salvo nunca volta ao navegador. O administrador
 * pode apenas substituir (novo valor) ou limpar; "Desfazer" volta a manter o atual.
 */
export function SecretField({ field, state, action, onChange, disabled, encryptionAvailable }: SecretFieldProps) {
    const [editing, setEditing] = useState(false)
    const inputId = `secret-${field.key}`
    const mode = action?.action === "clear" ? "clear" : editing || action?.action === "set" ? "set" : "keep"

    const reset = () => {
        setEditing(false)
        onChange(undefined)
    }

    return (
        <div className="flex flex-col gap-050">
            {/* O campo só existe no modo "substituir": o rótulo fica fora dele, apontando para o input. */}
            <Label htmlFor={inputId} isRequired={field.required}>
                {field.label}
            </Label>
            <AnimatePresence mode="wait" initial={false}>
                {mode === "set" ? (
                    <motion.div
                        key="set"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 4 }}
                        transition={{ duration: 0.18 }}
                        className="flex gap-2"
                    >
                        <div className={cn(fieldBoxVariants(), "flex-1")}>
                            <input
                                id={inputId}
                                type="password"
                                autoComplete="new-password"
                                autoFocus
                                placeholder={`Novo valor para ${field.label.toLowerCase()}`}
                                value={action?.action === "set" ? action.value : ""}
                                onChange={(event) =>
                                    onChange(event.target.value ? { action: "set", value: event.target.value } : undefined)
                                }
                                disabled={disabled}
                                className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-subtlest disabled:cursor-not-allowed"
                            />
                        </div>
                        <IconAction label="Desfazer" icon={<Undo2 className="size-4" aria-hidden />} onClick={reset} className="h-9 w-9" />
                    </motion.div>
                ) : (
                    <motion.div
                        key={mode}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 4 }}
                        transition={{ duration: 0.18 }}
                        className={cn(
                            "flex h-9 items-center justify-between gap-2 rounded-md border px-3",
                            mode === "clear" ? "border-danger bg-danger" : "border-default bg-neutral",
                        )}
                    >
                        <span className="flex items-center gap-2 text-sm">
                            {mode === "clear" ? (
                                <span className="text-danger">Será removido ao salvar</span>
                            ) : (
                                <>
                                    <span className={cn(state.configured ? "text-default" : "text-subtle")}>
                                        {SOURCE_LABEL[state.source]}
                                    </span>
                                    {state.configured && <span className="tracking-widest text-subtle">••••••••</span>}
                                </>
                            )}
                        </span>
                        <span className="-mr-2 flex items-center">
                            {mode === "clear" ? (
                                <IconAction label="Desfazer" icon={<Undo2 className="size-4" aria-hidden />} onClick={reset} />
                            ) : (
                                <>
                                    <IconAction
                                        label={
                                            encryptionAvailable
                                                ? state.configured
                                                    ? "Substituir"
                                                    : "Definir"
                                                : "Chave de criptografia ausente no servidor"
                                        }
                                        icon={<Pencil className="size-4" aria-hidden />}
                                        onClick={() => setEditing(true)}
                                        disabled={disabled || !encryptionAvailable}
                                    />
                                    {state.configured && (
                                        <IconAction
                                            label="Limpar"
                                            icon={<Eraser className="size-4" aria-hidden />}
                                            appearance="danger-subtle"
                                            onClick={() => onChange({ action: "clear" })}
                                            disabled={disabled}
                                        />
                                    )}
                                </>
                            )}
                        </span>
                    </motion.div>
                )}
            </AnimatePresence>
            {state.unreadable && (
                <p className="flex items-center gap-1 text-xs text-warning">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> O valor salvo não pôde ser lido com a chave atual; defina-o novamente.
                </p>
            )}
            {field.description && <HelperMessage>{field.description}</HelperMessage>}
        </div>
    )
}
