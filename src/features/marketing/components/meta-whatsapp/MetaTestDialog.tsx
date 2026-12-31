"use client"

import { AnimatePresence, motion } from "framer-motion"
import { FlaskConical } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { META_EVENT_LABELS, META_EVENTS } from "../../conversions/destinations/meta-whatsapp/constants"
import { connectionTestSchema, type ConnectionTestInput } from "../../conversions/destinations/meta-whatsapp/schemas"
import type { MetaConnectionDto, MetaTestDto } from "../../conversions/destinations/meta-whatsapp/types"
import { useTestMeta } from "../../hooks/useMetaWhatsApp"

const APPEARANCE = { recebido: "success", recusado: "danger", sem_confirmacao: "warning" } as const satisfies Record<MetaTestDto["resultado"], string>
const EVENT_OPTIONS = META_EVENTS.map((value) => ({ value, label: META_EVENT_LABELS[value] }))

export function MetaTestDialog({ connection, onClose }: { connection: MetaConnectionDto; onClose: () => void }) {
    const test = useTestMeta()
    const form = useForm<ConnectionTestInput>({ resolver: zodResolver(connectionTestSchema), mode: "onChange", defaultValues: { revisao: connection.revisao, codigoTeste: "", eventoMeta: "QualifiedLead" } })
    const { errors } = form.formState
    const submit = form.handleSubmit((values) => test.mutate({ id: connection.id, ...values }, { onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível testar.")) }))
    return (
        <Modal
            open
            onOpenChange={(open) => !open && !test.isPending && onClose()}
            icon={FlaskConical}
            title={`Testar ${connection.nome}`}
            description="Envia um evento fictício, sem dados de contato, para a aba Testar eventos. Não ativa a transmissão."
            footer={
                <>
                    <Button type="button" disabled={test.isPending} onClick={onClose}>
                        Fechar
                    </Button>
                    <Button type="submit" form="meta-test-form" appearance="primary" isLoading={test.isPending}>
                        Enviar teste
                    </Button>
                </>
            }
        >
            <form id="meta-test-form" className="space-y-4" noValidate onSubmit={(event) => void submit(event)}>
                <TextField label="Código de teste" isRequired placeholder="TEST12345" helperText="Copie da aba Testar eventos do Gerenciador de Eventos da Meta." error={errors.codigoTeste?.message} {...form.register("codigoTeste")} />
                <Controller control={form.control} name="eventoMeta" render={({ field }) => <Select label="Evento" options={EVENT_OPTIONS} value={field.value} onValueChange={field.onChange} />} />
                <AnimatePresence mode="wait">
                    {test.data && !test.isPending && (
                        <motion.div key={test.data.resultado} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} role="status">
                            <Alert appearance={APPEARANCE[test.data.resultado]}>{test.data.mensagem}</Alert>
                        </motion.div>
                    )}
                </AnimatePresence>
            </form>
        </Modal>
    )
}
