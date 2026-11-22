"use client"

import { useFieldArray, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Plus, Trash2 } from "lucide-react"
import { Button, IconButton } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { Switch } from "@/components/zaturno/switch"
import { TextField } from "@/components/zaturno/text-field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { FORM_GRID } from "@/components/crm/form-grid"
import { useRoles } from "@/features/roles/hooks/useRoles"
import { assistantMcpServerInputSchema, type AssistantMcpServerInput } from "../../mcp"

const EMPTY: AssistantMcpServerInput = { name: "", slug: "", description: "", enabled: false, transport: "http", url: "", headers: [], confirmations: {}, roleIds: [] }

interface AssistantMcpServerFormProps {
    initial: AssistantMcpServerInput | null
    pending: boolean
    onSubmit: (input: AssistantMcpServerInput) => void
    onCancel: () => void
}

/** Cadastro de um servidor MCP externo (mesmo schema da API). Cabeçalho salvo: deixe em branco para manter o valor. */
export function AssistantMcpServerForm({ initial, pending, onSubmit, onCancel }: AssistantMcpServerFormProps) {
    const form = useForm<AssistantMcpServerInput>({ resolver: zodResolver(assistantMcpServerInputSchema), mode: "onChange", defaultValues: initial ?? EMPTY })
    const headers = useFieldArray({ control: form.control, name: "headers" })
    const transport = useWatch({ control: form.control, name: "transport" })
    const roleIds = useWatch({ control: form.control, name: "roleIds" })
    const enabled = useWatch({ control: form.control, name: "enabled" })
    const roles = useRoles()
    const errors = form.formState.errors
    const toggleRole = (id: string, checked: boolean) =>
        form.setValue("roleIds", checked ? [...new Set([...roleIds, id])] : roleIds.filter((item) => item !== id), { shouldDirty: true, shouldValidate: true })

    return (
        // Sem <form>: a aba já fica dentro do formulário da página de IA (form aninhado é inválido).
        <div className="space-y-4" role="group" aria-label="Servidor MCP">
            <div className={FORM_GRID}>
                <TextField id="mcp-name" label="Nome" error={errors.name?.message} {...form.register("name")} />
                <TextField id="mcp-slug" label="Identificador" helperText="Letras minúsculas, números e _ (não muda o histórico)." error={errors.slug?.message} {...form.register("slug")} />
                <TextField id="mcp-url" label="URL" placeholder="https://servico.exemplo.com/mcp" error={errors.url?.message} className="sm:col-span-2" {...form.register("url")} />
                <TextField id="mcp-description" label="Descrição" error={errors.description?.message} className="sm:col-span-2" {...form.register("description")} />
            </div>
            <div className="space-y-1">
                <p className="text-sm font-medium">Transporte</p>
                <OptionTabs id="mcp-transport" aria-label="Transporte" options={[{ value: "http", label: "HTTP" }, { value: "sse", label: "SSE" }]} value={transport} onChange={(value) => form.setValue("transport", value, { shouldDirty: true })} />
            </div>
            <div className="space-y-2">
                <p className="text-sm font-medium">Cabeçalhos (ex.: Authorization)</p>
                {headers.fields.map((field, index) => (
                    <div key={field.id} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                        <TextField id={`mcp-header-key-${index}`} label="Nome" error={errors.headers?.[index]?.key?.message} {...form.register(`headers.${index}.key`)} />
                        <TextField id={`mcp-header-value-${index}`} label="Valor" type="password" placeholder={initial?.headers.some((header) => header.key === field.key) ? "Salvo (deixe em branco para manter)" : ""} {...form.register(`headers.${index}.value`)} />
                        <IconButton icon={Trash2} label="Remover cabeçalho" onClick={() => headers.remove(index)} />
                    </div>
                ))}
                <Button appearance="subtle" type="button" iconBefore={Plus} onClick={() => headers.append({ key: "", value: "" })}>
                    Adicionar cabeçalho
                </Button>
            </div>
            <div className="space-y-2">
                <p className="text-sm font-medium">Perfis que usam este servidor</p>
                {roles.isLoading ? (
                    <p className="text-xs text-muted-foreground">Carregando perfis…</p>
                ) : (roles.roles ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhum perfil disponível (é preciso poder ver os perfis).</p>
                ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                        {(roles.roles ?? []).map((role) => (
                            <Checkbox key={role._id} label={role.nome} checked={roleIds.includes(role._id)} onCheckedChange={(checked) => toggleRole(role._id, checked === true)} />
                        ))}
                    </div>
                )}
            </div>
            <Switch label="Servidor ligado" checked={enabled} onCheckedChange={(value) => form.setValue("enabled", value, { shouldDirty: true })} />
            <div className="flex justify-end gap-2">
                <Button type="button" appearance="subtle" onClick={onCancel}>
                    Cancelar
                </Button>
                <Button type="button" appearance="primary" isLoading={pending} onClick={() => void form.handleSubmit((values) => onSubmit({ ...values, headers: values.headers.map((header) => ({ key: header.key, value: header.value ? header.value : null })) }))()}>
                    Salvar servidor
                </Button>
            </div>
        </div>
    )
}
