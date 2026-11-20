"use client"

import { useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { apiTokenInputSchema, type ApiTokenInput } from "@/features/data-sources/schemas"
import { TokenEntitiesField, TokenReveal } from "@/features/data-sources/components/TokenFields"
import { Field } from "@/components/crm/field"
import { useCreateApiToken } from "../../hooks/useDataSources"

const fade = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/** Gera um token da API de entrada: nome + o que pode enviar; o valor aparece UMA vez, para copiar. */
export function CreateTokenDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                {/* Monta a cada abertura: o token gerado some ao fechar. */}
                {open && <CreateTokenContent onClose={() => onOpenChange(false)} />}
            </DialogContent>
        </Dialog>
    )
}

function CreateTokenContent({ onClose }: { onClose: () => void }) {
    const create = useCreateApiToken()
    const [token, setToken] = useState<string | null>(null)
    const form = useForm<ApiTokenInput>({ resolver: zodResolver(apiTokenInputSchema), defaultValues: { nome: "", entidades: ["clientes"] }, mode: "onChange" })
    const errors = form.formState.errors

    const submit = form.handleSubmit(async (input) => {
        const result = await create.mutateAsync(input).catch(() => null)
        if (result) setToken(result.token)
    })

    return (
        <AnimatePresence mode="wait" initial={false}>
            {token ? (
                <motion.div key="token" {...fade} className="space-y-4">
                    <DialogHeader>
                        <DialogTitle>Token gerado</DialogTitle>
                        <DialogDescription>Copie agora e guarde num lugar seguro: ele não aparece de novo. Se perder, revogue e gere outro.</DialogDescription>
                    </DialogHeader>
                    <TokenReveal token={token} scope="desta empresa" />
                    <DialogFooter>
                        <Button type="button" onClick={onClose}>
                            Concluir
                        </Button>
                    </DialogFooter>
                </motion.div>
            ) : (
                <motion.form key="form" {...fade} onSubmit={submit} className="space-y-4">
                    <DialogHeader>
                        <DialogTitle>Gerar token da API de entrada</DialogTitle>
                        <DialogDescription>Para o sistema da empresa enviar dados ao CRM. A fonte de cada entidade precisa ser “API de entrada”.</DialogDescription>
                    </DialogHeader>
                    <Field labelClassName="text-xs font-semibold" id="token-nome" label="Nome (quem vai usar)" error={errors.nome?.message}>
                        <Input id="token-nome" autoComplete="off" placeholder="ERP da empresa" {...form.register("nome")} />
                    </Field>
                    <Controller
                        control={form.control}
                        name="entidades"
                        render={({ field }) => <TokenEntitiesField value={field.value} onChange={field.onChange} error={errors.entidades?.message} />}
                    />
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={create.isPending}>
                            {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                            Gerar token
                        </Button>
                    </DialogFooter>
                </motion.form>
            )}
        </AnimatePresence>
    )
}
