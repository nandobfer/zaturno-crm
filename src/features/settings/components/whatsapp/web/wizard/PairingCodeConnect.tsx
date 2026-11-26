"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { KeyRound, Loader2 } from "lucide-react"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/crm/field"
import { phoneNumberSchema } from "@/features/whatsapp/evolution/schemas"

const pairingFormSchema = z.object({ numero: phoneNumberSchema })

interface PairingCodeConnectProps {
    code: string | null
    pending: boolean
    onRequest: (numero: string) => void
}

/**
 * Conexão por código de pareamento (copiado do Opex): o número do celular, validado enquanto digita (com DDI e DDD),
 * e o código de 8 caracteres em fonte grande, para digitar em WhatsApp › Dispositivos conectados › Conectar com número.
 */
export function PairingCodeConnect({ code, pending, onRequest }: PairingCodeConnectProps) {
    const form = useForm<z.input<typeof pairingFormSchema>, unknown, z.output<typeof pairingFormSchema>>({ resolver: zodResolver(pairingFormSchema), defaultValues: { numero: "" }, mode: "onChange" })
    const submit = form.handleSubmit(({ numero }) => onRequest(numero))
    return (
        <div className="space-y-4">
            <form onSubmit={(event) => void submit(event)} className="space-y-3" noValidate>
                <Field labelClassName="text-xs font-semibold" id="pairing-number" label="Número do celular com DDI e DDD" hint="Ex.: 5531999999999" error={form.formState.errors.numero?.message}>
                    <Input id="pairing-number" type="tel" inputMode="tel" autoComplete="off" {...form.register("numero")} />
                </Field>
                <Button type="submit" variant={code ? "outline" : "default"} disabled={pending || !form.formState.isValid}>
                    {pending ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />} {code ? "Gerar outro código" : "Gerar código de pareamento"}
                </Button>
            </form>
            <AnimatePresence mode="wait" initial={false}>
                {code && (
                    <motion.div key={code} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="rounded-lg border bg-muted/40 px-4 py-3 text-center">
                        <p className="text-xs text-muted-foreground">Digite este código no WhatsApp do celular</p>
                        <p className="break-all font-mono text-4xl font-semibold tracking-widest" aria-label="Código de pareamento" data-testid="pairing-code">
                            {code}
                        </p>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
