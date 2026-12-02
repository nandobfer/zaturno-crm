"use client"

import { useMemo, useState, type ReactNode } from "react"
import type { UseFormReturn } from "react-hook-form"
import { Building2, ShieldCheck } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { FieldError } from "@/components/zaturno/field"
import { cn } from "@/lib/zaturno/utils"
import { useCompanies } from "@/features/companies/hooks/useCompanies"
import { RoleChip } from "@/features/roles/components/permissions/RoleChip"
import type { BatchCreateInput } from "../../schemas"
import { useAssignableRoles, useInviteAvailability } from "../../hooks/useUsersAdmin"
import { AccessModeField, INVITE_CHECK_FAILED } from "../AccessModeField"
import { grantsAllCompanies } from "../../utils/company-access"
import { AllCompaniesNote } from "../AllCompaniesNote"
import { UserCompanyLinks } from "../UserCompanyLinks"
import { UserRoleSelect } from "../UserRoleSelect"
import { AccessPickerModal } from "./AccessPickerModal"

type Link = BatchCreateInput["empresas"][number]

const INVALID_RING = "ring-1 ring-(--sp-border-danger) ring-offset-4 ring-offset-(--sp-elevation-surface)"

/** "Órbita Pneus · todas as filiais" / "Órbita Pneus · 2 regionais, 3 filiais". */
export function describeLink(link: Link, companyName: string): string {
    const parts = [
        link.regionais.length > 0 && `${link.regionais.length} ${link.regionais.length === 1 ? "regional" : "regionais"}`,
        link.filiais.length > 0 && `${link.filiais.length} ${link.filiais.length === 1 ? "filial" : "filiais"}`,
    ].filter(Boolean)
    return `${companyName} · ${parts.length ? parts.join(", ") : "todas as filiais"}`
}

function SummaryRow({ label, invalid, action, children }: { label: string; invalid: boolean; action: ReactNode; children: ReactNode }) {
    return (
        <div data-invalid={invalid ? "true" : undefined} className={cn("flex flex-col gap-3 rounded-md sm:flex-row sm:items-center", invalid && INVALID_RING)}>
            <span className="w-24 shrink-0 text-sm font-semibold">{label}</span>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{children}</div>
            <div className="shrink-0">{action}</div>
        </div>
    )
}

/**
 * Passo 1 do cadastro em lote: os acessos, em resumo. Perfis e empresas/filiais/regionais são
 * escolhidos em modais (os mesmos componentes do cadastro individual), para a tela não crescer.
 */
export function BatchAccessStep({ form }: { form: UseFormReturn<BatchCreateInput> }) {
    const roles = useAssignableRoles(true)
    const companies = useCompanies()
    const [picking, setPicking] = useState<"perfis" | "empresas" | null>(null)
    const invite = useInviteAvailability(true)
    const cargos = form.watch("cargos")
    const empresas = form.watch("empresas")
    const acesso = form.watch("acesso")
    const { errors } = form.formState

    const roleById = useMemo(() => new Map((roles.data ?? []).map((role) => [role.id, role])), [roles.data])
    const companyName = useMemo(() => new Map((companies.data ?? []).map((company) => [company.id, company.nome])), [companies.data])
    const escolhidos = cargos.map((id) => roleById.get(id)).filter((role): role is NonNullable<typeof role> => Boolean(role))
    // Só os perfis ativos atribuíveis trazem escopos; perfil fora da lista não amplia o acesso.
    const acessoTodasEmpresas = escolhidos.length > 0 && escolhidos.length === cargos.length && grantsAllCompanies(escolhidos)

    return (
        <Card title="1. Acessos" headingLevel={2} description="Os mesmos para todas as pessoas da lista. O servidor confere antes de ler a lista.">
            <div className="flex flex-col gap-4">
                <div className="space-y-1">
                    <SummaryRow
                        label="Perfis"
                        invalid={Boolean(errors.cargos)}
                        action={
                            <Button iconBefore={ShieldCheck} onClick={() => setPicking("perfis")}>
                                {cargos.length ? "Alterar perfis" : "Escolher perfis"}
                            </Button>
                        }
                    >
                        {escolhidos.length ? escolhidos.map((role) => <RoleChip key={role.id} cargo={role} />) : <span className="text-sm text-muted-foreground">Nenhum perfil escolhido</span>}
                    </SummaryRow>
                    <FieldError id="lote-cargos-erro" error={errors.cargos?.message} />
                </div>
                <div className="border-t" />
                <div className="space-y-1">
                    <SummaryRow
                        label="Empresas"
                        invalid={Boolean(errors.empresas)}
                        action={
                            <Button iconBefore={Building2} onClick={() => setPicking("empresas")}>
                                {empresas.length ? "Alterar empresas" : "Escolher empresas"}
                            </Button>
                        }
                    >
                        {empresas.length ? (
                            <ul className="flex flex-col gap-0.5 text-sm">
                                {empresas.map((link) => (
                                    <li key={link.companyId}>{describeLink(link, companyName.get(link.companyId) ?? "Empresa")}</li>
                                ))}
                            </ul>
                        ) : (
                            <span className="text-sm text-muted-foreground">{acessoTodasEmpresas ? "Todas (pelo perfil)" : "Nenhuma empresa vinculada"}</span>
                        )}
                    </SummaryRow>
                    <FieldError id="lote-empresas-erro" error={errors.empresas?.message} />
                </div>
                <AllCompaniesNote visible={acessoTodasEmpresas} />
                <div className="border-t" />
                <AccessModeField
                    id="lote-acesso"
                    value={acesso}
                    onChange={(next) => form.setValue("acesso", next, { shouldDirty: true })}
                    availability={invite.isError ? INVITE_CHECK_FAILED : invite.data}
                    passwordLabel="Senha temporária"
                    passwordHint="Cada pessoa recebe uma senha temporária aleatória, exibida uma única vez no resultado para você entregar: ela não é enviada por e-mail."
                />
            </div>

            <AccessPickerModal
                open={picking === "perfis"}
                onOpenChange={(open) => !open && setPicking(null)}
                title="Escolher perfis"
                description="Os perfis que cada pessoa da lista recebe."
                icon={ShieldCheck}
                value={cargos}
                onApply={(next) => form.setValue("cargos", next, { shouldValidate: true, shouldDirty: true })}
            >
                {(draft, setDraft) => <UserRoleSelect value={draft} onChange={setDraft} roles={roles.data} isLoading={roles.isLoading} />}
            </AccessPickerModal>

            <AccessPickerModal
                open={picking === "empresas"}
                onOpenChange={(open) => !open && setPicking(null)}
                title="Escolher empresas e filiais"
                description="As empresas que estas pessoas acessam e, opcionalmente, as regionais e filiais de cada uma."
                icon={Building2}
                value={empresas}
                onApply={(next) => form.setValue("empresas", next, { shouldValidate: true, shouldDirty: true })}
            >
                {(draft, setDraft) => (
                    <>
                        <AllCompaniesNote visible={acessoTodasEmpresas} />
                        <UserCompanyLinks companies={companies.data ?? []} value={draft} onChange={setDraft} />
                    </>
                )}
            </AccessPickerModal>
        </Card>
    )
}
