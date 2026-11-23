"use client"

import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { ColorTokenSelect } from "@/components/crm/color-token-select"
import { FormToggleCard } from "@/components/crm/toggle-card"
import { Modal, ModalClose, footerClasses } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { TextArea } from "@/components/zaturno/textarea"
import { COLOR_PALETTE, COLOR_TOKENS, type ColorToken } from "@/lib/constants/color-palette"
import { cn } from "@/lib/zaturno/utils"
import { COLUMN_DESCRIPTION_MAX, COLUMN_NAME_MAX, type FunnelColumnDto } from "../../board"
import { columnInputSchema, type ColumnInput } from "../../board-schemas"
import { FUNNEL_COLUMN_ICON_LABEL, FunnelColumnGlyph } from "./column-icons"

/** Cores da paleta do quadro: as mesmas de cargos e perfis, gravadas como `#RRGGBB` (vão para gráficos). */
const PALETTE_HEX = new Map(COLOR_TOKENS.map((token) => [COLOR_PALETTE[token].hex.toUpperCase(), token]))
const toToken = (hex: string): ColorToken => PALETTE_HEX.get(hex.toUpperCase()) ?? "cinza"
const toHex = (token: ColorToken): string => COLOR_PALETTE[token].hex.toUpperCase()

interface FunnelColumnFormDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Coluna em edição; `null` cria uma nova. */
    column: FunnelColumnDto | null
    /** Criar logo depois desta coluna (o "+" entre colunas); `null`/ausente = no fim do kanban. */
    afterKey?: string | null
    saving: boolean
    onSubmit: (data: ColumnInput) => Promise<unknown>
}

/**
 * Formulário da coluna do funil (ZC-29, como o `ColumnFormDialog` do quadro do Opex): nome, cor,
 * ícone e descrição, mais as regras do funil nas colunas de andamento. A chave nunca muda — renomear
 * não mexe em nenhum lead, evento ou relatório.
 */
export function FunnelColumnFormDialog({ open, onOpenChange, column, afterKey, saving, onSubmit }: FunnelColumnFormDialogProps) {
    const editing = Boolean(column)
    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            size="lg"
            icon={editing ? "pencil" : "plus"}
            title={editing ? `Editar ${column?.nome}` : "Nova coluna"}
            description={editing ? "O nome muda só o rótulo: os leads, os eventos e os relatórios continuam na mesma coluna." : "A coluna nova nasce vazia e livre: as automações do funil continuam apontando para as colunas atuais."}
            className="max-h-[90vh]"
        >
            {open && <FunnelColumnForm column={column} afterKey={afterKey} saving={saving} onSubmit={onSubmit} onClose={() => onOpenChange(false)} />}
        </Modal>
    )
}

function FunnelColumnForm({ column, saving, onSubmit, onClose }: Omit<FunnelColumnFormDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
    const form = useForm({
        resolver: zodResolver(columnInputSchema),
        defaultValues: column
            ? {
                  nome: column.nome,
                  cor: column.cor,
                  icone: column.icone,
                  descricao: column.descricao,
                  permiteCriacao: column.permiteCriacao,
                  cancelaCotacoes: column.cancelaCotacoes,
                  exigeJustificativa: column.exigeJustificativa,
              }
            : { nome: "", cor: toHex("azul"), icone: "star" as const, descricao: "", permiteCriacao: true, cancelaCotacoes: false, exigeJustificativa: false },
        mode: "onChange",
    })
    const errors = form.formState.errors
    const rules = column ? column.tipo === "andamento" : true
    const submit = form.handleSubmit(async (data) => {
        await onSubmit(data as ColumnInput)
        onClose()
    })

    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <TextField id="coluna-nome" label="Nome" isRequired autoComplete="off" maxLength={COLUMN_NAME_MAX} placeholder="Ex.: Negociação" error={errors.nome?.message} {...form.register("nome")} />
            <div className={FORM_GRID}>
                <Field id="coluna-cor" label="Cor" error={errors.cor?.message}>
                    <Controller
                        control={form.control}
                        name="cor"
                        render={({ field }) => <ColorTokenSelect id="coluna-cor" aria-label="Cor da coluna" value={toToken(field.value)} onChange={(token) => field.onChange(toHex(token))} />}
                    />
                </Field>
                <Field id="coluna-icone" label="Ícone" error={errors.icone?.message}>
                    <Controller
                        control={form.control}
                        name="icone"
                        render={({ field }) => (
                            <div id="coluna-icone" role="radiogroup" aria-label="Ícone da coluna" className="flex flex-wrap gap-2">
                                {(Object.keys(FUNNEL_COLUMN_ICON_LABEL) as Array<keyof typeof FUNNEL_COLUMN_ICON_LABEL>).map((icone) => {
                                    const active = field.value === icone
                                    return (
                                        <button
                                            key={icone}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            aria-label={FUNNEL_COLUMN_ICON_LABEL[icone]}
                                            title={FUNNEL_COLUMN_ICON_LABEL[icone]}
                                            onClick={() => field.onChange(icone)}
                                            className={cn(
                                                "flex h-9 w-9 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focused",
                                                active ? "border-brand bg-brand-bold text-inverse" : "border-input hover:bg-neutral-subtle-hovered",
                                            )}
                                        >
                                            <FunnelColumnGlyph icon={icone} className="h-4 w-4" />
                                        </button>
                                    )
                                })}
                            </div>
                        )}
                    />
                </Field>
            </div>
            <TextArea
                id="coluna-descricao"
                label="Descrição"
                rows={4}
                maxLength={COLUMN_DESCRIPTION_MAX}
                showCount
                placeholder="Explique quando o lead entra nesta coluna e o que sai dela"
                helperText="Aparece na dica da coluna e no estado vazio dela."
                error={errors.descricao?.message}
                {...form.register("descricao")}
            />
            {rules && (
                <fieldset className="space-y-2">
                    <legend className="text-sm font-bold">Regras da coluna</legend>
                    <FormToggleCard
                        control={form.control}
                        name="permiteCriacao"
                        id="coluna-permite-criacao"
                        label="Permite criar leads aqui"
                        description="O botão “+” da coluna e a importação de planilha podem criar leads nesta etapa."
                        onLabel="Permite"
                        offLabel="Não permite"
                    />
                    <FormToggleCard
                        control={form.control}
                        name="cancelaCotacoes"
                        id="coluna-cancela-cotacoes"
                        label="Cancela cotações abertas ao voltar para cá"
                        description="Voltar para esta coluna, vindo de uma coluna posterior, pede justificativa e cancela as cotações abertas (com confirmação)."
                        onLabel="Cancela"
                        offLabel="Não cancela"
                    />
                    <FormToggleCard
                        control={form.control}
                        name="exigeJustificativa"
                        id="coluna-exige-justificativa"
                        label="Exige justificativa para entrar"
                        description="Todo movimento manual para esta coluna pede o motivo, mesmo quando a automação faria o mesmo caminho."
                        onLabel="Exige"
                        offLabel="Não exige"
                    />
                </fieldset>
            )}
            {column && column.tipo !== "andamento" && (
                <p className="rounded-md border border-default bg-neutral/40 p-3 text-xs text-subtle">
                    Esta é uma coluna de desfecho do funil ({column.tipo === "venda" ? "venda" : column.tipo === "perdido" ? "perda" : "opt-out"}). Nome, cor, ícone e descrição são editáveis; a
                    regra que fecha o lead continua a mesma.
                </p>
            )}
            <div className={cn(footerClasses, "sticky bottom-0 -mx-300 border-t border-default bg-surface")}>
                <ModalClose>
                    <Button type="button">Cancelar</Button>
                </ModalClose>
                <Button type="submit" appearance="primary" isLoading={saving}>
                    {column ? "Salvar coluna" : "Criar coluna"}
                </Button>
            </div>
        </form>
    )
}
