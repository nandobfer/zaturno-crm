"use client"

import { KeyRound } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import type { z } from "zod"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { connectionReconnectSchema } from "../../conversions/destinations/meta-whatsapp/schemas"

interface ReconnectDialogProps {
    connection: { id: string; nome: string; revisao: number }
    reconnect: { isPending: boolean; mutateAsync: (input: { id: string; revisao: number; credencial: string }) => Promise<unknown> }
    onClose: () => void
}

/** Troca a credencial de um vínculo com a Meta, dos dois conectores; quem chama traz a gravação. */
export function ReconnectDialog({ connection, reconnect, onClose }: ReconnectDialogProps) {
    const form = useForm<z.infer<typeof connectionReconnectSchema>>({ resolver: zodResolver(connectionReconnectSchema), mode: "onChange", defaultValues: { revisao: connection.revisao, credencial: "" } })
    const submit = form.handleSubmit(async (values) => {
        try {
            await reconnect.mutateAsync({ id: connection.id, ...values })
            toast.success("Credencial trocada. Verifique o vínculo.")
            onClose()
        } catch (error) {
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível trocar a credencial."))
        }
    })
    return (
        <Modal
            open
            onOpenChange={(open) => !open && !reconnect.isPending && onClose()}
            icon={KeyRound}
            title={`Reconectar ${connection.nome}`}
            description="A verificação recomeça. Se estava transmitindo, o vínculo fica pausado até você ativar de novo."
            footer={
                <>
                    <Button type="button" disabled={reconnect.isPending} onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" form="meta-reconnect-form" appearance="primary" isLoading={reconnect.isPending}>
                        Trocar credencial
                    </Button>
                </>
            }
        >
            <form id="meta-reconnect-form" noValidate autoComplete="off" onSubmit={(event) => void submit(event)}>
                <TextField label="Novo token publicitário" isRequired type="password" autoComplete="new-password" helperText="O token do atendimento não muda." error={form.formState.errors.credencial?.message} {...form.register("credencial")} />
            </form>
        </Modal>
    )
}
