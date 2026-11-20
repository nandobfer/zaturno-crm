"use client"

import { useEffect, type ReactNode } from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import { Textarea } from "@/components/ui/textarea"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { MOTIVO_MAX } from "../constants"
import { rejectRequestSchema, type RejectRequestInput } from "../schemas"

interface ReasonDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    title: string
    icon?: ReactNode
    description: ReactNode
    label?: string
    placeholder?: string
    confirmLabel: string
    variant?: "default" | "destructive"
    pending: boolean
    /** Devolve se deu certo (o diálogo fecha). */
    onSubmit: (motivo: string) => Promise<boolean>
}

/**
 * Diálogo de motivo obrigatório (issue #88), no padrão do "Alterar filial": "Pedir para minha carteira"
 * e "Recusar pedido". O mesmo schema da API (`motivoSchema`, 10 a 500 caracteres).
 */
export function ReasonDialog({ open, onOpenChange, title, icon, description, label = "Motivo", placeholder, confirmLabel, variant = "default", pending, onSubmit }: ReasonDialogProps) {
    const { isVisible, panelProps } = useDialogPresence(open)
    const form = useForm<RejectRequestInput>({ resolver: zodResolver(rejectRequestSchema), defaultValues: { motivo: "" }, mode: "onChange" })
    const motivo = useWatch({ control: form.control, name: "motivo" }) ?? ""

    useEffect(() => {
        if (open) form.reset({ motivo: "" })
    }, [open, form])

    const submit = form.handleSubmit(async (values) => {
        if (await onSubmit(values.motivo)) onOpenChange(false)
    })

    return (
        <Dialog open={isVisible} onOpenChange={(next) => !pending && onOpenChange(next)}>
            <DialogContent className="max-w-lg rounded-2xl p-0">
                <motion.div {...panelProps}>
                    <DialogHeader className="border-b border-border px-6 py-4">
                        <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
                            {icon}
                            {title}
                        </DialogTitle>
                        <DialogDescription>{description}</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4 px-6 py-4">
                        <Field labelClassName="text-xs font-semibold" id="portfolio-reason" label={label} error={form.formState.errors.motivo?.message}>
                            <Textarea id="portfolio-reason" rows={3} placeholder={placeholder} {...form.register("motivo")} />
                            <p className="text-right text-xs tabular-nums text-muted-foreground">
                                {motivo.trim().length}/{MOTIVO_MAX}
                            </p>
                        </Field>
                        <DialogFooter className="gap-2">
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
                                Cancelar
                            </Button>
                            <Button type="submit" variant={variant === "destructive" ? "destructive" : "default"} disabled={pending || !form.formState.isValid}>
                                {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                                {confirmLabel}
                            </Button>
                        </DialogFooter>
                    </form>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
