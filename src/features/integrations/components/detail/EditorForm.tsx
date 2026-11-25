"use client"

import type { Dispatch, SetStateAction } from "react"
import { motion } from "framer-motion"
import type { IntegrationDef } from "@/lib/integrations/catalog"
import type { IntegrationDetailDto } from "../../types"
import { AiEditorForm } from "@/features/ai/components/AiEditorForm"
import { AiProviderEditorForm } from "@/features/ai/components/provider/AiProviderEditorForm"
import { StorageEditorForm } from "@/features/storage/components/StorageEditorForm"
import { EngramindEditorForm } from "@/features/engramind/components/EngramindEditorForm"
import { MetaEditorForm } from "../meta/MetaEditorForm"
import { aiProviderOfIntegration } from "@/lib/ai/providers"
import { DefaultIntegrationSections } from "./DefaultIntegrationSections"
import { DetailHeader } from "./DetailHeader"
import type { Draft } from "./draft"

interface EditorFormProps {
    def: IntegrationDef
    data: IntegrationDetailDto
    draft: Draft
    setDraft: Dispatch<SetStateAction<Draft>>
    dirty: boolean
    readOnly: boolean
    pending: boolean
    canRunCrons: boolean
    /** Salva o rascunho; `true` se salvou. */
    onSave: () => Promise<boolean>
    onUndo: () => void
    onExplore: () => void
}

/** Formulário de configuração da integração (coluna da esquerda). A IA, os provedores de IA, o Storage S3, o Engramind e a Meta usam abas. */
export function EditorForm(props: EditorFormProps) {
    const { def, data, dirty, onSave } = props
    if (def.id === "ai") return <AiEditorForm {...props} />
    if (def.id === "storage_s3") return <StorageEditorForm {...props} />
    if (def.id === "engramind") return <EngramindEditorForm {...props} />
    if (def.id === "meta") return <MetaEditorForm {...props} />
    const aiProvider = aiProviderOfIntegration(def.id)
    if (aiProvider) return <AiProviderEditorForm {...props} provider={aiProvider} />

    return (
        <motion.form
            key="form"
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="flex min-w-0 flex-col gap-6"
            onSubmit={(event) => {
                event.preventDefault()
                if (dirty) void onSave()
            }}
        >
            <DetailHeader def={def} data={data} hasAnySecret={def.secretFields.length > 0} />

            <DefaultIntegrationSections {...props} />
        </motion.form>
    )
}
