"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { UserPlus } from "lucide-react"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { useCompanyUserOptions, useCreateCompanyUser, useLinkCompanyUser, useLookupCompanyUser } from "../hooks/useCompanyUsers"
import type { CompanyUserLookupDto } from "../types"
import { CompanyUserCreateForm } from "./CompanyUserCreateForm"
import { CompanyUserEmailStep } from "./CompanyUserEmailStep"
import { CompanyUserLinkForm } from "./CompanyUserLinkForm"

type Step = { kind: "email" } | { kind: "existing" | "linked" | "blocked" | "new"; email: string; lookup: CompanyUserLookupDto }

interface CompanyUserInviteDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** "Editar vínculo" de quem já é da empresa. */
    onEditLinked: (userId: string) => void
}

/** Passo depois da busca por e-mail: o que a tela faz com cada resposta do servidor. */
export function stepAfterLookup(email: string, lookup: CompanyUserLookupDto): Step {
    if (!lookup.existe) return { kind: "new", email, lookup }
    if (lookup.jaVinculado) return { kind: "linked", email, lookup }
    if (!lookup.gerenciavel) return { kind: "blocked", email, lookup }
    return { kind: "existing", email, lookup }
}

/**
 * Convidar por e-mail (ZC-17): e-mail → o servidor diz se a conta existe. Existe: só ganha o vínculo, com os perfis
 * e filiais desta empresa. Não existe: cadastro com o e-mail preenchido e travado, já vinculado a esta empresa.
 */
export function CompanyUserInviteDialog({ open, onOpenChange, onEditLinked }: CompanyUserInviteDialogProps) {
    const [step, setStep] = useState<Step>({ kind: "email" })
    const [lastEmail, setLastEmail] = useState("")
    const [lastOpen, setLastOpen] = useState(open)
    if (open !== lastOpen) {
        setLastOpen(open)
        if (open) {
            setStep({ kind: "email" })
            setLastEmail("")
        }
    }
    const options = useCompanyUserOptions(open)
    const lookup = useLookupCompanyUser()
    const link = useLinkCompanyUser()
    const create = useCreateCompanyUser()
    const close = () => onOpenChange(false)
    const backToEmail = () => setStep({ kind: "email" })

    const check = async (email: string) => {
        setLastEmail(email)
        const result = await lookup.mutateAsync(email).catch(() => null)
        if (result) setStep(stepAfterLookup(email, result))
    }

    return (
        <Modal open={open} onOpenChange={onOpenChange} title="Adicionar usuário" icon={UserPlus} className="max-h-[90vh] max-w-2xl">
            <div className="-mx-300 max-h-[70vh] overflow-y-auto px-300 py-2">
                <AnimatePresence mode="wait">
                    <motion.div key={step.kind} {...tabMotionProps}>
                        {step.kind === "email" && <CompanyUserEmailStep initialEmail={lastEmail} checking={lookup.isPending} onCancel={close} onSubmit={(email) => void check(email)} />}

                        {step.kind === "linked" && (
                            <div className="flex flex-col gap-6">
                                <Alert appearance="information" title="Já tem acesso">
                                    {step.lookup.nome} ({step.email}) já está vinculado a esta empresa.
                                </Alert>
                                <div className="flex justify-end gap-2">
                                    <Button onClick={backToEmail}>Outro e-mail</Button>
                                    <Button appearance="primary" onClick={() => step.lookup.id && onEditLinked(step.lookup.id)}>
                                        Editar vínculo
                                    </Button>
                                </div>
                            </div>
                        )}

                        {step.kind === "blocked" && (
                            <div className="flex flex-col gap-6">
                                <Alert appearance="warning" title="Fora do seu alcance">
                                    {step.lookup.nome} tem um perfil acima do seu. Peça a um administrador para vinculá-lo a esta empresa.
                                </Alert>
                                <div className="flex justify-end">
                                    <Button onClick={backToEmail}>Outro e-mail</Button>
                                </div>
                            </div>
                        )}

                        {step.kind === "existing" && (
                            <div className="flex flex-col gap-4">
                                <Alert appearance="information" title="Conta encontrada">
                                    {step.lookup.nome} ({step.email}) já tem conta. Ela só ganha acesso a esta empresa; os dados e as outras empresas
                                    dela não mudam.
                                </Alert>
                                <CompanyUserLinkForm
                                    initial={{ cargos: [], filiais: [], regionais: [] }}
                                    options={options.data}
                                    isLoading={options.isLoading}
                                    submitLabel="Vincular à empresa"
                                    saving={link.isPending}
                                    onCancel={backToEmail}
                                    onSubmit={async (input) => {
                                        const saved = await link.mutateAsync({ email: step.email, ...input }).catch(() => null)
                                        if (saved) close()
                                        return Boolean(saved)
                                    }}
                                />
                            </div>
                        )}

                        {step.kind === "new" && (
                            <CompanyUserCreateForm
                                email={step.email}
                                options={options.data}
                                isLoading={options.isLoading}
                                optionsError={options.isError}
                                saving={create.isPending}
                                onChangeEmail={backToEmail}
                                onCancel={close}
                                onSubmit={async (input) => {
                                    const saved = await create.mutateAsync(input).catch(() => null)
                                    if (saved) close()
                                    return Boolean(saved)
                                }}
                            />
                        )}
                    </motion.div>
                </AnimatePresence>
            </div>
        </Modal>
    )
}
