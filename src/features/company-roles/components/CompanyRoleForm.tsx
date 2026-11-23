"use client"

import { useMemo, useState } from "react"
import type { FieldErrors, UseFormRegister } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { useFormTabErrors } from "@/components/crm/form-tab-errors"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { useErrorFocus } from "@/hooks/useErrorFocus"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { RoleAuditTab } from "@/features/roles/components/role-form/RoleAuditTab"
import { RoleFormHeader } from "@/features/roles/components/role-form/RoleFormHeader"
import { RoleGeneralTab } from "@/features/roles/components/role-form/RoleGeneralTab"
import { RolePermissionsTab } from "@/features/roles/components/role-form/RolePermissionsTab"
import type { RoleFormData } from "@/features/roles/schemas/role.schema"
import { apiErrorMessage } from "@/lib/api"
import { catalog } from "@/lib/permissions/catalog"
import { companyRoleTree, hiddenCompanyRoleKeys } from "@/lib/permissions/company-role-tree"
import type { CompanyRoleFormData } from "../schemas"
import type { CompanyRoleDto } from "../types"
import { useCompanyRoleForm } from "../hooks/useCompanyRoleForm"
import { CompanyRoleSyncBanner } from "./CompanyRoleSyncBanner"

interface CompanyRoleFormProps {
    role?: CompanyRoleDto
    onCancel: () => void
}

type Tab = "geral" | "permissoes" | "log"

const GERAL_FIELDS = ["nome", "descricao", "cor", "ativo", "escopos"]
const LOCKED_SCOPES = ["empresa"] as const

function errorTabs(errors: FieldErrors<CompanyRoleFormData>): Tab[] {
    const tabs: Tab[] = []
    if (Object.keys(errors).some((key) => GERAL_FIELDS.includes(key))) tabs.push("geral")
    if (errors.permissoes) tabs.push("permissoes")
    return tabs
}

/**
 * Criação, edição e leitura de perfil da EMPRESA (ZC-26), com as abas do formulário global (Geral, Permissões e Log).
 * - A árvore nunca mostra Administração/Integrações e, ao criar/editar, só as chaves que quem edita tem; as chaves do
 *   perfil que ficam de fora são MANTIDAS ao salvar (aviso na árvore).
 * - "Restringir por empresa" fica marcado e travado: o perfil vale só nesta empresa.
 * - Leitura (perfil do dono, acima do alcance ou sem `company.roles.edit`): rodapé só com "Fechar".
 */
export function CompanyRoleForm({ role, onCancel }: CompanyRoleFormProps) {
    const [activeTab, setActiveTab] = useState<Tab>("geral")
    const { can, effective } = usePermissions()
    const somenteLeitura = role ? role.somenteLeitura : !can("company.roles.edit")

    const { register, setValue, watch, onSubmit, isSubmitting, formState } = useCompanyRoleForm({
        role,
        onSuccess: () => {
            toast.success(role ? (role.origem === "sincronizado" ? "Perfil atualizado e agora é só desta empresa" : "Perfil atualizado com sucesso") : "Perfil criado com sucesso")
            onCancel()
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Erro ao salvar perfil")),
    })
    const { errors, submitCount } = formState

    const nome = watch("nome")
    const cor = watch("cor")
    const ativo = watch("ativo")
    const permissoes = watch("permissoes")
    const escopos = watch("escopos") ?? []
    const selecionadas = useMemo(() => new Set(permissoes ?? []), [permissoes])

    const nodes = useMemo(() => (somenteLeitura ? companyRoleTree() : companyRoleTree(effective)), [somenteLeitura, effective])
    const ocultas = useMemo(() => (somenteLeitura ? 0 : hiddenCompanyRoleKeys([...selecionadas], effective).length), [somenteLeitura, selecionadas, effective])

    /** Quantas permissões os membros desta empresa PERDEM ao salvar. */
    const removidas = useMemo(() => {
        if (!role) return 0
        const conhecidas = (role.permissoes ?? []).filter((key) => catalog.isKnownKey(key))
        if (role.ativo && !ativo) return conhecidas.length
        return conhecidas.filter((key) => !selecionadas.has(key)).length
    }, [role, selecionadas, ativo])

    const { ref: formRef, focusError } = useErrorFocus()
    const tabsWithErrors = useFormTabErrors({ errors, submitCount, tabsWithErrors: errorTabs, activeTab, setActiveTab, focusError })
    const salvando = isSubmitting

    return (
        <div className="flex min-h-[70vh] flex-col overflow-hidden rounded-2xl border border-default bg-surface-raised shadow-sm">
            <RoleFormHeader nome={nome} cor={cor} onBack={onCancel} />

            <form ref={formRef} onSubmit={somenteLeitura ? (event) => event.preventDefault() : onSubmit} id="company-role-form" className="flex min-h-0 flex-1 flex-col" noValidate>
                {role && (
                    <div className="shrink-0 px-6 pt-4">
                        <CompanyRoleSyncBanner role={role} canRestore={!role.somenteLeitura} />
                    </div>
                )}
                <Tabs
                    label="Seções do formulário"
                    items={[
                        { value: "geral", label: "Geral", hasError: tabsWithErrors.has("geral") },
                        { value: "permissoes", label: "Permissões", hasError: tabsWithErrors.has("permissoes") },
                        ...(role && role.origem !== "dono" ? [{ value: "log", label: "Log de Auditoria" }] : []),
                    ]}
                    value={activeTab}
                    onValueChange={(value) => setActiveTab(value as Tab)}
                    fullWidth
                    className="flex min-h-0 flex-1 flex-col"
                    listClassName="shrink-0 px-6 pt-4"
                    listGuide={guideTarget("perfis.formulario.abas")["data-guide"]}
                >
                    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                        <AnimatePresence mode="wait">
                            {activeTab === "geral" && (
                                <TabsPanel value="geral" key="geral" forceMount>
                                    <motion.div {...tabMotionProps} className="space-y-4">
                                        <RoleGeneralTab
                                            register={register as unknown as UseFormRegister<RoleFormData>}
                                            errors={errors}
                                            cor={cor}
                                            ativo={ativo}
                                            escopos={escopos}
                                            onCorChange={(token) => setValue("cor", token)}
                                            onAtivoChange={(checked) => setValue("ativo", checked)}
                                            onEscoposChange={(next) => setValue("escopos", [...new Set(["empresa", ...next])], { shouldValidate: submitCount > 0 })}
                                            camposBloqueados={somenteLeitura}
                                            salvando={salvando}
                                            isAdminRole={false}
                                            membrosSemFilial={0}
                                            onReviewMembers={() => undefined}
                                            lockedScopes={LOCKED_SCOPES}
                                        />
                                    </motion.div>
                                </TabsPanel>
                            )}

                            {activeTab === "permissoes" && (
                                <TabsPanel value="permissoes" key="permissoes" forceMount>
                                    <motion.div {...tabMotionProps} className="space-y-3">
                                        <RolePermissionsTab
                                            selecionadas={selecionadas}
                                            onChange={(next) => setValue("permissoes", [...next])}
                                            readOnly={somenteLeitura || salvando}
                                            errors={errors}
                                            usuariosCount={role?.usuariosCount ?? 0}
                                            removidas={removidas}
                                            nodes={nodes}
                                            hiddenCount={ocultas}
                                        />
                                    </motion.div>
                                </TabsPanel>
                            )}

                            {role && activeTab === "log" && (
                                <TabsPanel value="log" key="log" forceMount>
                                    <RoleAuditTab role={role} />
                                </TabsPanel>
                            )}
                        </AnimatePresence>
                    </div>

                    <div className="flex shrink-0 justify-end gap-2 border-t border-default px-6 py-4">
                        <Button onClick={onCancel} disabled={salvando}>
                            {somenteLeitura ? "Fechar" : "Cancelar"}
                        </Button>
                        {!somenteLeitura && (
                            <Button type="submit" appearance="primary" isLoading={salvando}>
                                Salvar
                            </Button>
                        )}
                    </div>
                </Tabs>
            </form>
        </div>
    )
}
