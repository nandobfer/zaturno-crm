"use client"

import { AnimatePresence, motion } from "framer-motion"
import { FlaskConical } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { STANDARD_EVENTS } from "../../conversions/destinations/meta-web/constants"
import { webConnectionTestSchema, type WebConnectionTestInput } from "../../conversions/destinations/meta-web/schemas"
import type { MetaWebConnectionDto, MetaWebTestDto } from "../../conversions/destinations/meta-web/types"
import { useTestMetaWeb } from "../../hooks/useMetaWeb"

const APPEARANCE = { recebido: "success", recusado: "danger", sem_confirmacao: "warning" } as const satisfies Record<MetaWebTestDto["resultado"], string>

export function MetaWebTestDialog({ connection, onClose }: { connection: MetaWebConnectionDto; onClose: () => void }) {
    const test = useTestMetaWeb()
    const events = [...new Set([...connection.mapeamentos.map((item) => item.eventoMeta), ...STANDARD_EVENTS])]
    const form = useForm<WebConnectionTestInput>({ resolver: zodResolver(webConnectionTestSchema), mode: "onChange", defaultValues: { revisao: connection.revisao, codigoTeste: "", eventoMeta: events[0] } })
    const { errors } = form.formState
    const submit = form.handleSubmit((values) => test.mutate({ id: connection.id, ...values }, { onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível testar.")) }))
    return (
        <Modal
            open
            onOpenChange={(open) => !open && !test.isPending && onClose()}
            icon={FlaskConical}
            title={`Testar ${connection.nome}`}
            description="Envia um evento fictício, sem dados de clientes, para a aba Testar eventos. Não ativa a transmissão."
            footer={
                <>
                    <Button type="button" disabled={test.isPending} onClick={onClose}>
                        Fechar
                    </Button>
                    <Button type="submit" form="meta-web-test-form" appearance="primary" isLoading={test.isPending}>
                        Enviar teste
                    </Button>
                </>
            }
        >
            <form id="meta-web-test-form" className="space-y-4" noValidate onSubmit={(event) => void submit(event)}>
                <TextField label="Código de teste" isRequired placeholder="TEST12345" helperText="Copie da aba Testar eventos do Gerenciador de Eventos da Meta." error={errors.codigoTeste?.message} {...form.register("codigoTeste")} />
                <Controller control={form.control} name="eventoMeta" render={({ field }) => <Select label="Evento" options={events.map((value) => ({ value, label: value }))} value={field.value} onValueChange={field.onChange} />} />
                <Controller
                    control={form.control}
                    name="ciente"
                    render={({ field }) => (
                        <Checkbox label="Sei que o evento fictício chega ao conjunto de dados real" helperText="A Meta pode contá-lo na medição e na otimização dos anúncios." checked={field.value === true} onCheckedChange={(checked) => field.onChange(checked === true)} error={errors.ciente?.message} />
                    )}
                />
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
