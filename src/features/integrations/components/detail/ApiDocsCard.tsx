"use client"

import type { Dispatch, SetStateAction } from "react"
import { motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import type { IntegrationDetailDto } from "../../types"
import { SwaggerDocsField } from "../SwaggerDocsField"
import { cardMotion, type Draft } from "./draft"

interface ApiDocsCardProps {
    data: IntegrationDetailDto
    draft: Draft
    setDraft: Dispatch<SetStateAction<Draft>>
    dirty: boolean
    readOnly: boolean
    onExplore: () => void
}

/** Card "Documentação da API": URL do Swagger e entrada para o explorador. */
export function ApiDocsCard({ data, draft, setDraft, dirty, readOnly, onExplore }: ApiDocsCardProps) {
    return (
        <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.03 }}>
            <Card
                title="Documentação da API"
                description={
                    data.explorerAuth
                        ? `O explorador autentica as chamadas no servidor: ${data.explorerAuth}.`
                        : "Sem autenticação automática: o explorador chama a API sem credenciais."
                }
            >
                <SwaggerDocsField
                    value={draft.swaggerUrl}
                    onChange={(swaggerUrl) => setDraft((prev) => ({ ...prev, swaggerUrl }))}
                    savedUrl={data.swaggerUrl}
                    dirty={dirty}
                    canExplore={data.canExplore}
                    disabled={readOnly}
                    managed={data.swaggerUrlManaged === true}
                    onExplore={onExplore}
                />
            </Card>
        </motion.div>
    )
}
