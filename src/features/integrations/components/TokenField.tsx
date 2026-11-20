"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Check, Copy, RefreshCcw } from "lucide-react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { HelperMessage } from "@/components/zaturno/field"
import { TextField } from "@/components/zaturno/text-field"
import type { PublicFieldDef } from "@/lib/integrations/catalog"
import { IconAction } from "./IconAction"

/** 32 bytes aleatórios em hexadecimal (64 caracteres) — mesmo formato de `openssl rand -hex 32`. */
export function generateApiToken(): string {
    const bytes = new Uint8Array(32)
    crypto.getRandomValues(bytes)
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

interface TokenFieldProps {
    field: PublicFieldDef
    value: string
    onChange: (value: string) => void
    disabled?: boolean
    /** Token atualmente salvo — gerar um novo exige confirmação só quando ele existe. */
    hasSavedValue: boolean
}

/**
 * Token visível (entregue a clientes) com ações Copiar e Gerar novo token. O novo token só
 * passa a valer ao salvar o formulário.
 */
export function TokenField({ field, value, onChange, disabled, hasSavedValue }: TokenFieldProps) {
    const inputId = `field-${field.key}`
    const [copied, setCopied] = useState(false)
    const [confirming, setConfirming] = useState(false)

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            toast.success("Token copiado")
            setTimeout(() => setCopied(false), 1500)
        } catch {
            toast.error("Não foi possível copiar o token")
        }
    }

    const regenerate = () => {
        onChange(generateApiToken())
        setConfirming(false)
        toast.info("Novo token gerado. Salve para aplicar.")
    }

    return (
        <div className="flex flex-col gap-050">
            <div className="flex items-end gap-1">
                <TextField
                    id={inputId}
                    label={field.label}
                    isRequired={field.required}
                    className="flex-1"
                    inputClassName="font-mono text-xs"
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    disabled={disabled}
                    spellCheck={false}
                    autoComplete="off"
                />
                <IconAction
                    label="Copiar"
                    className="h-9 w-9"
                    onClick={() => void copy()}
                    disabled={!value}
                    icon={
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.span
                                key={copied ? "ok" : "copy"}
                                initial={{ scale: 0.6, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.6, opacity: 0 }}
                                transition={{ duration: 0.15 }}
                                className="inline-flex"
                            >
                                {copied ? <Check className="size-4 text-icon-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                            </motion.span>
                        </AnimatePresence>
                    }
                />
                <IconAction
                    label="Gerar novo token"
                    className="h-9 w-9"
                    onClick={() => (hasSavedValue ? setConfirming(true) : regenerate())}
                    disabled={disabled}
                    icon={<RefreshCcw className="size-4" aria-hidden />}
                />
            </div>
            {field.description && <HelperMessage>{field.description}</HelperMessage>}

            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                appearance="primary"
                title="Gerar novo token?"
                description="Ao salvar, o token atual deixa de funcionar e os clientes que o usam precisarão receber o novo."
                confirmLabel="Gerar novo token"
                onConfirm={regenerate}
            />
        </div>
    )
}
