"use client"

import { useMemo, type FormEvent } from "react"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"
import type { FieldErrors } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { toast } from "sonner"
import { canManageRole, toRoleLike } from "@nandobfer/perfix"
import { Button } from "@/components/zaturno/button"
import { useFormTabErrors } from "@/components/crm/form-tab-errors"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { useErrorFocus } from "@/hooks/useErrorFocus"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { apiErrorMessage } from "@/lib/api"
import { catalog } from "@/lib/permissions/catalog"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import type { RoleFormData } from "../schemas/role.schema"
import type { IRole } from "../types"
import { useRoleForm } from "../hooks/useRoleForm"
import { useRoleMembersEditor } from "../hooks/useRoleMembersEditor"
import { useRoleLearningCourses } from "../hooks/useRoleLearningCourses"
import { hasAssociatedBranch } from "../utils/has-associated-branch"
import { RoleMembersPanel } from "./RoleMembersPanel"
import { RoleLearningCourses } from "./permissions/RoleLearningCourses"
import { RoleAuditTab } from "./role-form/RoleAuditTab"
import { RoleFormHeader } from "./role-form/RoleFormHeader"
import { RoleGeneralTab } from "./role-form/RoleGeneralTab"
import { RolePermissionsTab } from "./role-form/RolePermissionsTab"

interface RoleFormProps {
    role?: IRole // presente = modo edição
    onCancel: () => void
}

/** Abas do formulário de perfil, cada uma no caminho (`/administracao/perfis/{id}/permissoes`, ZC-27); Membros e Log só na edição. */
export const ROLE_FORM_SCREEN_TABS = [
    { id: "geral", label: "Geral" },
    { id: "permissoes", label: "Permissões" },
    { id: "membros", label: "Membros" },
    { id: "log", label: "Log de Auditoria" },
] as const satisfies readonly ScreenTab[]
type RoleTab = (typeof ROLE_FORM_SCREEN_TABS)[number]["id"]

const GERAL_FIELDS = ["nome", "descricao", "cor", "ativo", "escopos"]

/** Abas com erro, na ordem das abas. */
const BASE_TABS: readonly RoleTab[] = ["geral", "permissoes"]

function roleErrorTabs(errors: FieldErrors<RoleFormData>): RoleTab[] {
    const tabs: RoleTab[] = []
    if (Object.keys(errors).some((key) => GERAL_FIELDS.includes(key))) tabs.push("geral")
    if (errors.permissoes) tabs.push("permissoes")
    return tabs
}

/**
 * Criação, edição e visualização de perfil (copiado do Smart Desk, decomposto em abas).
 *
 * O RODAPÉ É ÚNICO E FICA FORA DA ÁREA QUE ROLA: só o corpo rola; header, abas e rodapé ficam
 * fixos. Dois níveis de bloqueio, porque são duas rotas com guardas diferentes: `camposBloqueados`
 * (Geral e Permissões — `roles.edit` + hierarquia) e `membrosBloqueados` (aba Membros — também
 * `users.edit`). Sem espelhar isso aqui, a tela ofereceria uma edição que volta 403.
 */
export function RoleForm({ role, onCancel }: RoleFormProps) {
    const tabRoute = useTabRoute<RoleTab>(role ? `/administracao/perfis/${String(role._id)}` : "/administracao/perfis/novo", role ? ROLE_FORM_SCREEN_TABS.map((tab) => tab.id) : BASE_TABS)
    const activeTab: RoleTab = tabRoute.active ?? "geral"
    const setActiveTab = tabRoute.go
    const { cargos, userId, can, canAll, isAdministrator } = usePermissions()
    const members = useRoleMembersEditor(role)
    const learning = useRoleLearningCourses(role)

    const isAdminRole = role?.slug === ADMIN_ROLE_SLUG
    const cargoForaDoAlcance = useMemo(() => {
        if (!role) return false
        return isAdminRole ? !isAdministrator : !canManageRole(cargos, toRoleLike(role))
    }, [cargos, isAdminRole, isAdministrator, role])
    const camposBloqueados = !can("roles.edit") || cargoForaDoAlcance
    const membrosBloqueados = !canAll(["roles.edit", "users.edit"]) || cargoForaDoAlcance

    const { register, setValue, watch, onSubmit, isSubmitting, formState } = useRoleForm({
        role,
        onSuccess: async () => {
            // Membros vão por outra rota, então só depois de o perfil salvar. Se falharem, a tela
            // NÃO fecha: o usuário precisa ver por que (409 de filial, perfil inativo…).
            if (!(await members.salvarMembros())) return
            // Cursos do Aprender: rota própria, depois do perfil salvo. Se falhar, a tela não fecha.
            if (!(await learning.salvarCursos())) return
            toast.success(`Perfil ${role ? "atualizado" : "criado"} com sucesso`)
            onCancel()
        },
        onError: (error: unknown) => toast.error(apiErrorMessage(error, "Erro ao salvar perfil")),
    })
    const { errors, submitCount } = formState

    // Perfil totalmente bloqueado salva só membros, quando essa segunda capacidade existe.
    const handleSubmit = camposBloqueados
        ? async (event: FormEvent) => {
              event.preventDefault()
              if (!(await members.salvarMembros())) return
              toast.success("Membros atualizados com sucesso")
              onCancel()
          }
        : onSubmit

    const nome = watch("nome")
    const cor = watch("cor")
    const ativo = watch("ativo")
    const permissoes = watch("permissoes")
    const escopos = watch("escopos") ?? []
    const restringeFilial = escopos.includes("filial")
    const selecionadas = useMemo(() => new Set(permissoes ?? []), [permissoes])

    const membrosSemFilial = useMemo(() => {
        if (!restringeFilial) return 0
        const selecionados = new Set(members.membros)
        return members.usuarios.filter((usuario) => selecionados.has(usuario._id) && !hasAssociatedBranch(usuario)).length
    }, [members.membros, members.usuarios, restringeFilial])

    /** Quantas permissões os membros PERDEM ao salvar (só chaves que ainda existem no catálogo). */
    const removidas = useMemo(() => {
        if (!role) return 0
        const conhecidas = (role.permissoes ?? []).filter((key) => catalog.isKnownKey(key))
        if (role.ativo && !ativo) return conhecidas.length
        return conhecidas.filter((key) => !selecionadas.has(key)).length
    }, [role, selecionadas, ativo])

    // Salvar com erro em outra aba abre a aba (uma vez por envio) e leva o foco ao primeiro campo com erro.
    const { ref: formRef, focusError } = useErrorFocus()
    const tabsWithErrors = useFormTabErrors({ errors, submitCount, tabsWithErrors: roleErrorTabs, activeTab, setActiveTab, focusError })

    const salvando = isSubmitting || members.isSaving || learning.isSaving
    // Sem nada editável o rodapé vira só "Fechar" — um Salvar inerte é pior que nenhum.
    const podeSalvar = !camposBloqueados || (!membrosBloqueados && !!role)

    return (
        <div className="flex min-h-[70vh] flex-col overflow-hidden rounded-2xl border border-default bg-surface-raised shadow-sm">
            <RoleFormHeader nome={nome} cor={cor} onBack={onCancel} />

            <form ref={formRef} onSubmit={handleSubmit} id="role-form" className="flex min-h-0 flex-1 flex-col" noValidate>
                <Tabs
                    label="Seções do formulário"
                    items={[
                        { value: "geral", label: "Geral", hasError: tabsWithErrors.has("geral") },
                        { value: "permissoes", label: "Permissões", hasError: tabsWithErrors.has("permissoes") },
                        ...(role
                            ? [
                                  { value: "membros", label: "Membros" },
                                  { value: "log", label: "Log de Auditoria" },
                              ]
                            : []),
                    ]}
                    value={activeTab}
                    onValueChange={(value) => setActiveTab(value as RoleTab)}
                    fullWidth
                    className="flex min-h-0 flex-1 flex-col"
                    listClassName="shrink-0 px-6 pt-4"
                >
                    {/* ÚNICA área que rola, e é um bloco comum — numa coluna flex os cartões encolheriam. */}
                    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                        <AnimatePresence mode="wait">
                            {activeTab === "geral" && (
                                <TabsPanel value="geral" key="geral" forceMount>
                                    <motion.div {...tabMotionProps} className="space-y-4">
                                        <RoleGeneralTab
                                            register={register}
                                            errors={errors}
                                            cor={cor}
                                            ativo={ativo}
                                            escopos={escopos}
                                            onCorChange={(token) => setValue("cor", token)}
                                            onAtivoChange={(checked) => {
                                                setValue("ativo", checked)
                                                if (!checked) members.descartarInclusoes()
                                            }}
                                            onEscoposChange={(next) => setValue("escopos", next, { shouldValidate: submitCount > 0 })}
                                            camposBloqueados={camposBloqueados}
                                            salvando={salvando}
                                            isAdminRole={isAdminRole}
                                            membrosSemFilial={membrosSemFilial}
                                            onReviewMembers={() => setActiveTab("membros")}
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
                                            readOnly={camposBloqueados || isAdminRole || salvando}
                                            errors={errors}
                                            usuariosCount={role?.usuariosCount ?? 0}
                                            removidas={removidas}
                                        />
                                        <RoleLearningCourses
                                            isNew={!role}
                                            isAdminRole={isAdminRole}
                                            courses={learning.courses}
                                            selected={learning.selected}
                                            onToggle={learning.toggle}
                                            isLoading={learning.isLoading}
                                            isError={learning.isError}
                                            readOnly={camposBloqueados || salvando}
                                        />
                                    </motion.div>
                                </TabsPanel>
                            )}

                            {role && activeTab === "membros" && (
                                <TabsPanel value="membros" key="membros" forceMount>
                                    <motion.div {...tabMotionProps}>
                                        <RoleMembersPanel
                                            value={members.membros}
                                            onChange={members.setMembros}
                                            immutableUserIds={userId ? [userId] : []}
                                            disabled={salvando || membrosBloqueados}
                                            additionsDisabled={!ativo}
                                            additionsDisabledReason="Perfis inativos não podem receber novos membros."
                                            branchRestrictionEnabled={restringeFilial}
                                            disabledReason={
                                                cargoForaDoAlcance
                                                    ? "Este perfil está acima do seu alcance hierárquico. A lista está em modo de leitura."
                                                    : membrosBloqueados
                                                      ? "Você não tem permissão para conceder perfis, então esta lista está em modo de leitura."
                                                      : undefined
                                            }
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
                            {podeSalvar ? "Cancelar" : "Fechar"}
                        </Button>
                        {podeSalvar && (
                            <Button type="submit" appearance="primary" isLoading={salvando} disabled={camposBloqueados && !members.membrosMudaram}>
                                Salvar
                            </Button>
                        )}
                    </div>
                </Tabs>
            </form>
        </div>
    )
}
