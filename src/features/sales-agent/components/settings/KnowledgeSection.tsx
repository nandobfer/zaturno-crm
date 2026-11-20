"use client"

import { AnimatePresence } from "framer-motion"
import { BookOpen } from "lucide-react"
import { Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { EmptyState } from "@/components/feedback/EmptyState"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { ProductAttributesSection } from "@/features/products/components/settings/ProductAttributesSection"
import { knowledgeSchema, type SalesAgentConfig } from "../../schemas"
import type { AgentAttributeDto } from "../../types"
import { KnowledgeCardList } from "./KnowledgeCardList"
import { KnowledgeBaseSection } from "./knowledge-base/KnowledgeBaseSection"
import { SubstituteAttributesField } from "./SubstituteAttributesField"
import { SectionShell } from "./SectionShell"
import { useSectionForm } from "./useSectionForm"

const NONE = "__nenhum__"

/**
 * Aba Conhecimento: os atributos do produto (criar, editar, arquivar — os mesmos de Configurações ›
 * Produtos), o atributo que define a família e a ficha de cada família (escrever, excluir, nova
 * família). Família sem ficha ativa é apresentada só pelos atributos. Abaixo, os atributos que o
 * substituto precisa manter e a Base de conhecimento (documentos lidos pela IA, issue #285).
 */
export function KnowledgeSection({ saved, attributes, aiAvailable, onDirtyChange }: { saved: SalesAgentConfig["conhecimento"]; attributes: AgentAttributeDto[]; aiAvailable: boolean; onDirtyChange: (dirty: boolean) => void }) {
    const { form, dirty, submit, pending, undo } = useSectionForm<SalesAgentConfig["conhecimento"]>("conhecimento", zodResolver(knowledgeSchema) as never, saved, onDirtyChange)
    const { can } = usePermissions()
    const canManageAttributes = can("settings.products.manage")
    const canViewAttributes = canManageAttributes || can("settings.products.view")
    const lists = attributes.filter((attr) => attr.tipo === "lista" && !attr.interno)

    return (
        <>
            {canViewAttributes && <ProductAttributesSection canManage={canManageAttributes} />}
            <SectionShell title="Conhecimento" description="Família é um atributo do tipo lista (ex.: linha). Cada valor ganha uma ficha com o que o agente pode dizer." dirty={dirty} pending={pending} onUndo={undo} onSave={() => void submit()}>
                {lists.length === 0 ? (
                    <EmptyState
                        icon={BookOpen}
                        title="Nenhum atributo do tipo lista"
                        description={canManageAttributes ? 'Crie em "Atributos do produto", acima, um atributo do tipo lista (ex.: linha) para agrupar os produtos em famílias.' : "Peça a quem gerencia as configurações de produtos para criar um atributo do tipo lista (ex.: linha) para agrupar os produtos em famílias."}
                        className="py-6"
                    />
                ) : (
                    <div className="space-y-1.5">
                        <Label>Atributo que define a família</Label>
                        <Controller
                            control={form.control}
                            name="familiaAtributo"
                            render={({ field }) => (
                                <Select value={field.value ?? NONE} onValueChange={(value) => field.onChange(value === NONE ? null : value)}>
                                    <SelectTrigger aria-label="Atributo da família">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={NONE}>Sem famílias</SelectItem>
                                        {lists.map((attr) => (
                                            <SelectItem key={attr.chave} value={attr.chave}>
                                                {attr.rotulo}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        />
                    </div>
                )}
                <Controller control={form.control} name="substitutoAtributos" render={({ field }) => <SubstituteAttributesField attributes={attributes.filter((attr) => !attr.interno)} value={field.value ?? []} onChange={field.onChange} />} />
            </SectionShell>

            <AnimatePresence initial={false}>{saved.familiaAtributo && <KnowledgeCardList key="cards" familiaChave={saved.familiaAtributo} aiAvailable={aiAvailable} canManageAttributes={canManageAttributes} />}</AnimatePresence>
            <KnowledgeBaseSection />
        </>
    )
}
