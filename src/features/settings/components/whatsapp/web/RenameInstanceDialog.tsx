"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { motion } from "framer-motion"
import { Loader2, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/crm/field"
import { apiErrorMessage } from "@/lib/api"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { renameInstanceSchema } from "@/features/whatsapp/evolution/schemas"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"
import { useRenameWhatsAppWebInstance } from "../../../hooks/useWhatsAppWebInstances"

/** Troca o rótulo da instância (o mesmo schema da rota, validado enquanto digita). */
export function RenameInstanceDialog({ instance, onClose }: { instance: WhatsAppWebInstanceDto | null; onClose: () => void }) {
    const { isVisible, panelProps } = useDialogPresence(instance !== null)
    if (!isVisible || !instance) return null
    return <RenamePanel instance={instance} onClose={onClose} panelProps={panelProps} />
}

function RenamePanel({ instance, onClose, panelProps }: { instance: WhatsAppWebInstanceDto; onClose: () => void; panelProps: ReturnType<typeof useDialogPresence>["panelProps"] }) {
    const rename = useRenameWhatsAppWebInstance(instance.id)
    const form = useForm<{ rotulo: string }>({ resolver: zodResolver(renameInstanceSchema), defaultValues: { rotulo: instance.rotulo }, mode: "onChange" })
    useEffect(() => form.reset({ rotulo: instance.rotulo }), [instance.rotulo, form])
    const submit = form.handleSubmit(async ({ rotulo }) => {
        try {
            await rename.mutateAsync(rotulo)
            onClose()
        } catch (error) {
            form.setError("rotulo", { type: "server", message: apiErrorMessage(error, "Não foi possível renomear a instância.") })
        }
    })
    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-md overflow-hidden rounded-2xl p-0">
                <motion.div {...panelProps} className="flex flex-col">
                    <DialogHeader className="border-b px-6 py-4">
                        <DialogTitle className="flex items-center gap-2 text-lg">
                            <Pencil className="h-5 w-5 text-primary" aria-hidden /> Renomear instância
                        </DialogTitle>
                        <DialogDescription>O rótulo aparece nos seletores de número e no selo das conversas.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(event) => void submit(event)} noValidate>
                        <div className="px-6 py-4">
                            <Field labelClassName="text-xs font-semibold" id="instance-rename" label="Rótulo" error={form.formState.errors.rotulo?.message}>
                                <Input id="instance-rename" maxLength={60} autoComplete="off" {...form.register("rotulo")} />
                            </Field>
                        </div>
                        <DialogFooter className="gap-2 border-t px-6 py-4">
                            <Button type="button" variant="outline" onClick={onClose} disabled={rename.isPending}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={rename.isPending || !form.formState.isValid}>
                                {rename.isPending && <Loader2 className="animate-spin" aria-hidden />} Salvar
                            </Button>
                        </DialogFooter>
                    </form>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
