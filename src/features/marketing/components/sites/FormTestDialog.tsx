"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { CircleCheck, CircleX, FlaskConical } from "lucide-react"
import { toast } from "sonner"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { useTestForm } from "../../hooks/useMarketingSites"
import { FORM_FIELD_LABELS, FORM_FIELDS, SITE_LIMITS, type FormField } from "../../sites/constants"
import type { MarketingFormDto, MarketingSiteDto } from "../../sites/types"

const SAMPLE: Record<FormField, string> = { nome: "Pessoa de teste", celular: "(45) 99999-0000", telefone: "", email: "", cargo: "" }

/** Teste local com dados fictícios. */
export function FormTestDialog({ site, item, onClose }: { site: MarketingSiteDto; item: MarketingFormDto; onClose: () => void }) {
    const test = useTestForm()
    const [values, setValues] = useState(SAMPLE)
    const run = () => {
        const campos = Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim()))
        test.mutate({ siteId: site.id, formId: item.id, campos }, { onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível testar.")) })
    }
    return (
        <Modal
            open
            onOpenChange={(open) => !open && onClose()}
            icon={FlaskConical}
            title={`Testar ${item.nome}`}
            description="Use dados fictícios. Nada é gravado e a situação do site não muda."
            footer={
                <>
                    <Button type="button" onClick={onClose}>
                        Fechar
                    </Button>
                    <Button type="submit" form="marketing-form-test" appearance="primary" isLoading={test.isPending}>
                        Testar
                    </Button>
                </>
            }
        >
            <form
                id="marketing-form-test"
                noValidate
                className="space-y-4"
                onSubmit={(event) => {
                    event.preventDefault()
                    run()
                }}
            >
                <div className={FORM_GRID}>
                    {FORM_FIELDS.map((field) => (
                        <TextField key={field} label={FORM_FIELD_LABELS[field]} maxLength={SITE_LIMITS.valor} value={values[field]} onChange={(event) => setValues((current) => ({ ...current, [field]: event.target.value }))} />
                    ))}
                </div>
                {test.data && (
                    <motion.div className="space-y-3" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} role="status">
                        <Alert appearance={test.data.aprovado ? "success" : "warning"}>{test.data.resultado}</Alert>
                        <ul className="space-y-2 text-sm">
                            {test.data.verificacoes.map((check) => (
                                <li key={check.texto} className="flex items-start gap-2">
                                    {check.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-icon-success" aria-label="Certo" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-icon-danger" aria-label="A corrigir" />}
                                    <span>{check.texto}</span>
                                </li>
                            ))}
                        </ul>
                    </motion.div>
                )}
            </form>
        </Modal>
    )
}
