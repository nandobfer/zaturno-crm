"use client"

import { Lock } from "lucide-react"
import type { FieldErrors, UseFormRegister } from "react-hook-form"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { FieldError, Label } from "@/components/zaturno/field"
import { Switch } from "@/components/zaturno/switch"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import type { ScopeName } from "@/lib/permissions/scopes"
import { cn } from "@/lib/utils"
import type { RoleFormData } from "../../schemas/role.schema"
import { RoleColorSelect } from "../RoleColorSelect"
import { RoleScopeSelector } from "./RoleScopeSelector"

interface RoleGeneralTabProps {
    register: UseFormRegister<RoleFormData>
    errors: FieldErrors<RoleFormData>
    cor: string
    ativo: boolean
    escopos: readonly string[]
    onCorChange: (token: string) => void
    onAtivoChange: (checked: boolean) => void
    onEscoposChange: (next: ScopeName[]) => void
    /** Campos do perfil fora do alcance do usuário (somente leitura). */
    camposBloqueados: boolean
    salvando: boolean
    isAdminRole: boolean
    /** Membros selecionados sem filial em alguma empresa, com o escopo `filial` restrito. */
    membrosSemFilial: number
    onReviewMembers: () => void
    /** Escopos sempre marcados e travados (perfis da empresa, ZC-26). */
    lockedScopes?: readonly ScopeName[]
}

/** Aba Geral do formulário de perfil (copiada do `RoleForm` do Smart Desk). */
export function RoleGeneralTab({
    register,
    errors,
    cor,
    ativo,
    escopos,
    onCorChange,
    onAtivoChange,
    onEscoposChange,
    camposBloqueados,
    salvando,
    isAdminRole,
    membrosSemFilial,
    onReviewMembers,
    lockedScopes,
}: RoleGeneralTabProps) {
    return (
        <>
            {isAdminRole && (
                <div className="flex items-start gap-2 rounded-lg border border-default bg-surface-sunken px-3 py-2.5 text-xs text-subtle">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                        <strong>Administrador.</strong> Nome, descrição, cor e membros são editáveis. O perfil permanece
                        ativo, sem restrição de escopo e sempre concede acesso total.
                    </span>
                </div>
            )}

            <TextField
                id="nome"
                label="Nome"
                isRequired
                error={errors.nome?.message}
                {...register("nome")}
                placeholder="Ex: Analista de Marketing"
                maxLength={60}
                disabled={camposBloqueados}
            />

            <TextArea
                id="descricao"
                label="Descrição"
                error={errors.descricao?.message}
                {...register("descricao")}
                placeholder="O que este perfil permite fazer"
                rows={2}
                maxLength={500}
                disabled={camposBloqueados}
            />

            <div className="flex flex-col gap-050" data-invalid={errors.cor ? "true" : undefined}>
                <Label isRequired>Cor</Label>
                <RoleColorSelect value={cor} onChange={onCorChange} disabled={salvando || camposBloqueados} />
                <FieldError id="cor-error" error={errors.cor?.message} />
            </div>

            {/*
             * Não há campo "Prioridade": a hierarquia é a ORDEM da lista de Perfis, definida
             * arrastando — como no Discord. Quem a escreve é `PUT /api/roles/reorder`.
             */}
            <div className="rounded-lg border border-default bg-surface-sunken p-4">
                <Switch
                    id="ativo"
                    label="Ativo"
                    helperText="Perfis inativos não concedem permissões nem recebem novos membros"
                    error={errors.ativo?.message}
                    checked={ativo}
                    onCheckedChange={onAtivoChange}
                    disabled={salvando || camposBloqueados || isAdminRole}
                />
            </div>

            <div
                data-invalid={errors.escopos ? "true" : undefined}
                className={cn("rounded-md", errors.escopos && "outline outline-1 outline-offset-4 outline-(--sp-border-danger)")}
            >
                <RoleScopeSelector value={escopos} onChange={onEscoposChange} disabled={salvando || camposBloqueados || isAdminRole} lockedScopes={lockedScopes} />
            </div>
            <FieldError id="escopos-error" error={errors.escopos?.message ?? (errors.escopos ? "Escopo desconhecido" : undefined)} />

            {membrosSemFilial > 0 && (
                <Alert
                    appearance="warning"
                    isAnnounced
                    title={
                        membrosSemFilial === 1
                            ? "1 membro deste perfil não possui filial associada."
                            : membrosSemFilial + " membros deste perfil não possuem filial associada."
                    }
                    actions={
                        <Button size="sm" onClick={onReviewMembers}>
                            Revisar membros
                        </Button>
                    }
                >
                    {membrosSemFilial === 1
                        ? "Com a restrição ativa, esse membro não terá acesso aos dados vinculados a filiais. Atribua uma filial na aba Membros."
                        : "Com a restrição ativa, esses membros não terão acesso aos dados vinculados a filiais. Corrija as pendências na aba Membros."}
                </Alert>
            )}
        </>
    )
}
