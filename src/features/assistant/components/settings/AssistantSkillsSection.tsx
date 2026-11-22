"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Download, Plus, Sparkles, Trash2 } from "lucide-react"
import { Button, IconButton } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Switch } from "@/components/zaturno/switch"
import { TextField } from "@/components/zaturno/text-field"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import type { AssistantSkillDto } from "../../skills"
import { useAssistantSkills, useDeleteAssistantSkill, useInstallAssistantSkill, useSaveAssistantSkill, useToggleAssistantSkill } from "../../hooks/useAssistantSettings"
import { AssistantSkillForm } from "./AssistantSkillForm"

/**
 * Skills (cópia do modelo de skills do Agente Opex): SKILL.md criadas aqui ou instaladas de um repositório público
 * do GitHub. Só as ligadas entram nas conversas; o assistente carrega a skill quando o pedido combina com ela.
 */
export function AssistantSkillsSection({ readOnly }: { readOnly: boolean }) {
    const skills = useAssistantSkills()
    const save = useSaveAssistantSkill()
    const install = useInstallAssistantSkill()
    const toggle = useToggleAssistantSkill()
    const remove = useDeleteAssistantSkill()
    const [editing, setEditing] = useState<AssistantSkillDto | "new" | null>(null)
    const [deleting, setDeleting] = useState<AssistantSkillDto | null>(null)
    const [source, setSource] = useState("")

    if (skills.isLoading) return <Skeleton shape="rect" height="12rem" />
    if (skills.isError) return <ErrorState title="Não foi possível carregar as skills" onRetry={() => void skills.refetch()} />
    const list = skills.data ?? []

    return (
        <Card title="Skills" description="Instruções reutilizáveis para tarefas específicas." actions={!readOnly && editing === null ? <Button onClick={() => setEditing("new")} iconBefore={Plus}>Nova skill</Button> : undefined}>
            {!readOnly && editing === null && (
                <div className="mb-4 flex flex-wrap items-end gap-2">
                    <TextField id="skill-source" label="Instalar do GitHub" placeholder="dono/repositorio/pasta-da-skill" value={source} onChange={(event) => setSource(event.target.value)} className="min-w-0 flex-1" />
                    <Button type="button" iconBefore={Download} isLoading={install.isPending} disabled={!source.trim()} onClick={() => install.mutate({ source: source.trim(), enabled: false }, { onSuccess: () => setSource("") })}>
                        Instalar
                    </Button>
                </div>
            )}
            <AnimatePresence mode="wait" initial={false}>
                {editing !== null ? (
                    <motion.div key="form" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
                        <AssistantSkillForm initial={editing === "new" ? null : editing} pending={save.isPending} onCancel={() => setEditing(null)} onSubmit={(input) => save.mutate({ id: editing === "new" ? null : editing.id, input }, { onSuccess: () => setEditing(null) })} />
                    </motion.div>
                ) : list.length === 0 ? (
                    <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <EmptyState icon={Sparkles} title="Nenhuma skill" description="Crie uma skill ou instale de um repositório público do GitHub." actionLabel={readOnly ? undefined : "Nova skill"} onAction={readOnly ? undefined : () => setEditing("new")} />
                    </motion.div>
                ) : (
                    <motion.ul key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-2">
                        {list.map((skill) => (
                            <li key={skill.id} className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
                                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => !readOnly && setEditing(skill)} disabled={readOnly}>
                                    <p className="truncate text-sm font-medium">{skill.name}</p>
                                    <p className="line-clamp-2 text-xs text-muted-foreground">{skill.description}</p>
                                    <p className="text-[11px] text-muted-foreground">{skill.origin.kind === "github" ? `GitHub · ${skill.origin.repo}${skill.origin.path ? `/${skill.origin.path}` : ""}` : "Criada no CRM"}</p>
                                </button>
                                <Switch label={`Ligar ${skill.name}`} isLabelHidden checked={skill.enabled} disabled={readOnly} onCheckedChange={(enabled) => toggle.mutate({ id: skill.id, enabled })} />
                                <IconButton icon={Trash2} label={`Excluir ${skill.name}`} disabled={readOnly} onClick={() => setDeleting(skill)} />
                            </li>
                        ))}
                    </motion.ul>
                )}
            </AnimatePresence>
            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Excluir a skill?"
                description={`O assistente deixa de usar "${deleting?.name ?? ""}".`}
                confirmLabel="Excluir"
                variant="destructive"
                onConfirm={() => {
                    if (deleting) remove.mutate(deleting.id)
                    setDeleting(null)
                }}
            />
        </Card>
    )
}
