"use client"

import { useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/crm/field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Checkbox, CheckboxGroup } from "@/components/zaturno/checkbox"
import {
    MCP_DOMAINS,
    MCP_DOMAIN_LABELS,
    PERSONAL_TOKEN_ACCESS,
    PERSONAL_TOKEN_ACCESS_LABELS,
    PERSONAL_TOKEN_DEFAULT_EXPIRATION,
    PERSONAL_TOKEN_EXPIRATION_LABELS,
    PERSONAL_TOKEN_EXPIRATIONS,
} from "@/features/mcp/constants"
import { personalTokenInputSchema, type PersonalTokenData, type PersonalTokenInput } from "@/features/mcp/schemas"
import type { PersonalApiTokenDto } from "@/features/mcp/types"
import { useCreatePersonalApiToken } from "../../../hooks/usePersonalApiTokens"
import { PersonalTokenReveal } from "./PersonalTokenReveal"

const fade = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

interface Props {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** "Gerar outro": o novo nasce com o nome e o escopo deste, que é revogado ao gerar. */
    replacing?: PersonalApiTokenDto | null
}

/** Gera um token pessoal do MCP: nome, acesso, domínios e validade; o valor aparece UMA vez, para copiar. */
export function CreatePersonalTokenDialog({ open, onOpenChange, replacing = null }: Props) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                {/* Monta a cada abertura: o token gerado some ao fechar. */}
                {open && <CreateContent replacing={replacing} onClose={() => onOpenChange(false)} />}
            </DialogContent>
        </Dialog>
    )
}

function CreateContent({ replacing, onClose }: { replacing: PersonalApiTokenDto | null; onClose: () => void }) {
    const create = useCreatePersonalApiToken()
    const [token, setToken] = useState<string | null>(null)
    const form = useForm<PersonalTokenInput, unknown, PersonalTokenData>({
        resolver: zodResolver(personalTokenInputSchema),
        defaultValues: {
            nome: replacing?.nome ?? "",
            acesso: replacing?.acesso ?? "leitura",
            dominios: replacing?.dominios ?? [],
            expiracao: PERSONAL_TOKEN_DEFAULT_EXPIRATION,
            ...(replacing ? { substituiTokenId: replacing.id } : {}),
        },
        mode: "onChange",
    })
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
                        <DialogDescription>Copie agora e guarde num lugar seguro. Se perder, revogue e gere outro.</DialogDescription>
                    </DialogHeader>
                    <PersonalTokenReveal token={token} />
                    <DialogFooter>
                        <Button type="button" onClick={onClose}>
                            Concluir
                        </Button>
                    </DialogFooter>
                </motion.div>
            ) : (
                <motion.form key="form" {...fade} onSubmit={submit} className="space-y-4">
                    <DialogHeader>
                        <DialogTitle>{replacing ? `Gerar outro token para “${replacing.nome}”` : "Gerar token de acesso de agentes"}</DialogTitle>
                        <DialogDescription>
                            {replacing
                                ? "O token atual deixa de funcionar assim que o novo for gerado."
                                : "Para conectar um agente de IA (Claude, OpenCode…) ao MCP do Zaturno. Ele age como você e nunca pode mais do que você."}
                        </DialogDescription>
                    </DialogHeader>
                    <Field labelClassName="text-xs font-semibold" id="personal-token-nome" label="Nome (qual agente ou dispositivo vai usar)" error={errors.nome?.message}>
                        <Input id="personal-token-nome" autoComplete="off" placeholder="OpenCode do notebook" {...form.register("nome")} />
                    </Field>
                    <Field labelClassName="text-xs font-semibold" id="personal-token-acesso" label="Acesso" error={errors.acesso?.message}>
                        <Controller
                            control={form.control}
                            name="acesso"
                            render={({ field }) => (
                                <OptionTabs
                                    id="personal-token-acesso"
                                    aria-label="Acesso"
                                    className="w-full"
                                    options={PERSONAL_TOKEN_ACCESS.map((value) => ({ value, label: PERSONAL_TOKEN_ACCESS_LABELS[value] }))}
                                    value={field.value}
                                    onChange={field.onChange}
                                />
                            )}
                        />
                    </Field>
                    <Controller
                        control={form.control}
                        name="dominios"
                        render={({ field }) => {
                            const value = field.value ?? []
                            return (
                                <CheckboxGroup label="Domínios liberados" helperText="Nenhum marcado = todos. Menos domínios deixam a lista de ferramentas do agente menor." error={errors.dominios?.message}>
                                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                                        {MCP_DOMAINS.map((dominio) => (
                                            <Checkbox
                                                key={dominio}
                                                label={MCP_DOMAIN_LABELS[dominio]}
                                                checked={value.includes(dominio)}
                                                onCheckedChange={(checked) => field.onChange(checked === true ? [...value, dominio] : value.filter((item) => item !== dominio))}
                                            />
                                        ))}
                                    </div>
                                </CheckboxGroup>
                            )
                        }}
                    />
                    <Field labelClassName="text-xs font-semibold" id="personal-token-expiracao" label="Validade" error={errors.expiracao?.message}>
                        <Controller
                            control={form.control}
                            name="expiracao"
                            render={({ field }) => (
                                <OptionTabs
                                    id="personal-token-expiracao"
                                    aria-label="Validade"
                                    className="w-full"
                                    options={PERSONAL_TOKEN_EXPIRATIONS.map((value) => ({ value, label: PERSONAL_TOKEN_EXPIRATION_LABELS[value] }))}
                                    value={field.value ?? PERSONAL_TOKEN_DEFAULT_EXPIRATION}
                                    onChange={field.onChange}
                                />
                            )}
                        />
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={create.isPending}>
                            {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                            {replacing ? "Gerar outro" : "Gerar token"}
                        </Button>
                    </DialogFooter>
                </motion.form>
            )}
        </AnimatePresence>
    )
}
