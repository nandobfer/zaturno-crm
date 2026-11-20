"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, CornerDownRight } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TEXT_SOURCE, type SourceCatalog, type TemplateField, type VariableSource } from "../utils/variables"
import { SourcePicker } from "./SourcePicker"

interface VariableSourceFieldProps<T extends string> {
    catalog: SourceCatalog<T>
    field: TemplateField
    value: VariableSource<T> | undefined
    onChange: (value: VariableSource<T>) => void
    open: boolean
    onOpenChange: (open: boolean) => void
    /**
     * Destinatário já conhecido (Nova conversa): o valor que vai sair com esta origem. Vazio → aviso
     * para escolher outra origem. Sem esta função (campanha), as origens por destinatário pedem o
     * valor para quando o dado estiver vazio.
     */
    resolve?: (source: VariableSource<T>) => string | null
    disabled?: boolean
}

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.18 } } as const

/** Número do badge: `{{n}}` no cabeçalho/corpo; posição do botão em "Botões". */
const badgeOf = (field: TemplateField) => (field.kind === "button" ? field.index + 1 : field.number)

/**
 * Uma variável do template: badge com o número + exemplo do template, origem em `SourcePicker` e,
 * conforme a origem, o texto livre, o valor para quando o dado do cliente estiver vazio (campanha)
 * ou o valor que vai sair (destinatário conhecido).
 */
export function VariableSourceField<T extends string>({ catalog, field, value, onChange, open, onOpenChange, resolve, disabled }: VariableSourceFieldProps<T>) {
    const id = `var-${field.key.replace(".", "-")}`
    const perRecipient = value ? catalog.perRecipient.includes(value.tipo) : false
    const showResolved = Boolean(resolve && value && value.tipo !== TEXT_SOURCE && value.campo)
    const resolved = showResolved && value && resolve ? resolve(value) : null

    const pick = ({ tipo, campo }: { tipo: T; campo?: string }) => {
        if (tipo === TEXT_SOURCE) return onChange({ tipo, valor: value?.tipo === TEXT_SOURCE ? value.valor : field.example })
        onChange({ tipo, campo, ...(catalog.perRecipient.includes(tipo) ? { seVazio: value?.seVazio ?? "" } : {}) })
    }

    return (
        <div className="space-y-2 rounded-md border p-3" data-testid="template-variable">
            <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 font-mono text-xs font-semibold text-primary-foreground" aria-hidden>
                    {badgeOf(field)}
                </span>
                <span className="sr-only">{field.label}</span>
                {field.kind === "button" && (
                    <span className="truncate text-sm font-medium" aria-hidden>
                        {field.label}
                    </span>
                )}
                {field.example && <span className="truncate text-sm text-muted-foreground" data-testid="variable-example">{field.example}</span>}
            </div>
            <SourcePicker catalog={catalog} label={field.label} value={value} open={open} onOpenChange={onOpenChange} onPick={pick} disabled={disabled} />
            <AnimatePresence initial={false}>
                {showResolved && (
                    <motion.p key="resolvido" {...reveal} className="overflow-hidden text-xs" data-testid="variable-resolved">
                        {resolved ? (
                            <span className="flex items-center gap-1 text-muted-foreground">
                                <CornerDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden /> Vai sair: <span className="truncate font-medium text-foreground">{resolved}</span>
                            </span>
                        ) : (
                            <span role="alert" className="flex items-center gap-1 text-amber-700">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden /> Este dado está vazio no cadastro: escolha outra origem ou texto livre.
                            </span>
                        )}
                    </motion.p>
                )}
                {value?.tipo === TEXT_SOURCE && (
                    <motion.div key="texto" {...reveal} className="space-y-1.5 overflow-hidden">
                        <Label htmlFor={`${id}-valor`}>Texto</Label>
                        <Input id={`${id}-valor`} value={value.valor ?? ""} maxLength={1024} disabled={disabled} onChange={(event) => onChange({ tipo: value.tipo, valor: event.target.value })} placeholder="Mesmo texto para todos os clientes" />
                    </motion.div>
                )}
                {perRecipient && value && (
                    <motion.div key="seVazio" {...reveal} className="space-y-1.5 overflow-hidden">
                        <Label htmlFor={`${id}-vazio`}>Se o dado estiver vazio, usar</Label>
                        <Input
                            id={`${id}-vazio`}
                            value={value.seVazio ?? ""}
                            maxLength={1024}
                            disabled={disabled}
                            onChange={(event) => onChange({ ...value, seVazio: event.target.value })}
                            placeholder="Ex.: cliente"
                            aria-invalid={!value.seVazio?.trim()}
                        />
                        <p className="text-xs text-muted-foreground">A Meta não aceita variável vazia: este texto entra quando o cadastro não tiver o dado.</p>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
