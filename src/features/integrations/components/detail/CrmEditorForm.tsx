"use client"

import { motion } from "framer-motion"
import { DetailHeader, type IntegrationEditorFormProps } from "@nandobfer/integracoes/react"
import { DefaultIntegrationSections } from "./DefaultIntegrationSections"
import { SectionDraftContext, useSectionDraftHost } from "./section-draft"

/**
 * Formulário padrão das integrações do CRM (coluna da esquerda): cabeçalho e seções da central, com os cards próprios
 * do CRM. Um card com rascunho próprio (Planos) entra no mesmo rodapé "Desfazer"/"Salvar" da página.
 */
export function CrmEditorForm(props: IntegrationEditorFormProps) {
    const { def, data, readOnly } = props
    const page = useSectionDraftHost(props)

    return (
        <SectionDraftContext.Provider value={page.context}>
            <motion.form
                key="form"
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="flex min-w-0 flex-col gap-6"
                onSubmit={(event) => {
                    event.preventDefault()
                    if (page.dirty && !readOnly) void page.saveAll()
                }}
            >
                <DetailHeader def={def} data={data} hasAnySecret={def.secretFields.length > 0} />
                <DefaultIntegrationSections {...props} dirty={page.dirty} pending={page.pending} onUndo={page.undoAll} />
            </motion.form>
        </SectionDraftContext.Provider>
    )
}
