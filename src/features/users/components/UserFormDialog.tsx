"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useForm, type FieldErrors, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { FieldError } from "@/components/zaturno/field"
import { Modal, footerClasses } from "@/components/zaturno/modal"
import { useFormTabErrors } from "@/components/crm/form-tab-errors"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { useErrorFocus } from "@/hooks/useErrorFocus"
import { cn } from "@/lib/zaturno/utils"
import { maskPhoneBR } from "@/lib/phone-mask"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { useCompanies } from "@/features/companies/hooks/useCompanies"
import { userCreateSchema, userInputSchema, type UserFormValues } from "../schemas"
import type { AdminUserDto } from "../services/user-admin-service"
import { useAssignableRoles, useInviteAvailability, useSaveUser } from "../hooks/useUsersAdmin"
import { UserCompanyLinks } from "./UserCompanyLinks"
import { UserGeneralTab } from "./UserGeneralTab"
import { UserRoleSelect } from "./UserRoleSelect"
import { grantsAllCompanies } from "../utils/company-access"
import { AllCompaniesNote } from "./AllCompaniesNote"
import { INVITE_CHECK_FAILED } from "./AccessModeField"

interface UserFormDialogProps {
    open: boolean
    user: AdminUserDto | null
    isSelf: boolean
    onOpenChange: (open: boolean) => void
}

type Tab = "geral" | "perfis" | "empresas"

// ZC-82: convite por e-mail por padrão; sem convite disponível, o campo do acesso cai em senha inicial.
const empty: UserFormValues = { nome: "", email: "", telefone: "", ativo: true, cargos: [], empresas: [], acesso: "convite", senha: "", confirmarSenha: "" }

/** Campos validados ao avançar de cada etapa do passo a passo de criação. */
const CAMPOS_POR_ETAPA: Partial<Record<Tab, (keyof UserFormValues)[]>> = { geral: ["nome", "email", "telefone", "acesso", "senha", "confirmarSenha"], perfis: ["cargos"] }
const ROTULO_PROXIMA_ETAPA: Record<Exclude<Tab, "geral">, string> = { perfis: "Definir Perfis", empresas: "Vincular Empresas" }
const ETAPAS_CRIACAO: Tab[] = ["geral", "perfis", "empresas"]
/** Contorno de erro de um grupo sem controle nativo (perfis, empresas), na cor de erro do DS. */
const INVALID_RING = "ring-1 ring-(--sp-border-danger) ring-offset-4 ring-offset-(--sp-elevation-surface)"

/** Abas com erro, na ordem das abas. */
export function userErrorTabs(errors: FieldErrors<UserFormValues>): Tab[] {
    const tabs: Tab[] = []
    if (errors.nome || errors.email || errors.telefone || errors.senha || errors.confirmarSenha) tabs.push("geral")
    if (errors.cargos) tabs.push("perfis")
    if (errors.empresas) tabs.push("empresas")
    return tabs
}

/**
 * Cadastro/edição de usuário no padrão do Smart Desk: abas Geral | Perfis | Empresas e filiais,
 * passo a passo ao cadastrar (o rodapé avança até a última etapa) e salto para a aba com erro.
 * A entrada e a saída animadas ficam com o Modal do Design System.
 */
export function UserFormDialog({ open, user, isSelf, onOpenChange }: UserFormDialogProps) {
    const [activeTab, setActiveTab] = useState<Tab>("geral")
    const [lastOpen, setLastOpen] = useState(open)
    // Cada abertura começa na aba Geral (ajuste de estado no render, sem efeito).
    if (open !== lastOpen) {
        setLastOpen(open)
        if (open) setActiveTab("geral")
    }
    // Cadastrar exige o acesso (convite ou senha inicial, mesmo schema da API); editar não mexe na senha.
    const isEditRef = useRef(user !== null)
    isEditRef.current = user !== null
    const resolver = useMemo<Resolver<UserFormValues>>(() => {
        const create = zodResolver(userCreateSchema) as unknown as Resolver<UserFormValues>
        const edit = zodResolver(userInputSchema) as unknown as Resolver<UserFormValues>
        return (values, context, options) => (isEditRef.current ? edit : create)(values, context, options)
    }, [])
    const form = useForm<UserFormValues>({ resolver, defaultValues: empty, mode: "onChange" })
    const roles = useAssignableRoles(open)
    const invite = useInviteAvailability(open && user === null)
    const companies = useCompanies()
    const save = useSaveUser(user?.id ?? null)
    const isEditMode = user !== null
    const cargos = form.watch("cargos")
    const empresas = form.watch("empresas")
    const { errors, submitCount } = form.formState

    useEffect(() => {
        if (open)
            form.reset(
                user
                    ? { nome: user.nome, email: user.email, telefone: maskPhoneBR(user.telefone, true), ativo: user.ativo, cargos: user.cargos.map((c) => c.id), empresas: user.empresas, acesso: "senha", senha: "", confirmarSenha: "" }
                    : empty,
            )
    }, [open, user, form])

    // Salvar com erro em outra aba abre a aba e leva o foco ao primeiro campo com erro.
    const { ref: formRef, focusError } = useErrorFocus()
    const tabsWithErrors = useFormTabErrors({ errors, submitCount, tabsWithErrors: userErrorTabs, activeTab, setActiveTab, focusError })

    // Só os perfis ativos atribuíveis trazem escopos; perfil fora da lista não amplia o acesso.
    const acessoTodasEmpresas = useMemo(() => {
        const byId = new Map((roles.data ?? []).map((role) => [role.id, role]))
        const escolhidos = cargos.map((id) => byId.get(id)).filter((role): role is NonNullable<typeof role> => Boolean(role))
        return escolhidos.length === cargos.length && grantsAllCompanies(escolhidos)
    }, [cargos, roles.data])

    const etapas = isEditMode ? [] : ETAPAS_CRIACAO
    const indiceEtapa = etapas.indexOf(activeTab)
    const proximaEtapa = indiceEtapa >= 0 ? (etapas[indiceEtapa + 1] as Exclude<Tab, "geral"> | undefined) : undefined

    const avancarEtapa = async () => {
        if (!proximaEtapa) return
        const campos = CAMPOS_POR_ETAPA[activeTab]
        if (campos && !(await form.trigger(campos))) {
            focusError()
            return
        }
        setActiveTab(proximaEtapa)
    }

    const submit = form.handleSubmit(async (data) => {
        const payload = user
            ? { nome: data.nome, telefone: data.telefone, ativo: data.ativo, empresas: data.empresas, ...(isSelf ? {} : { cargos: data.cargos }) }
            : data.acesso === "convite"
              ? { ...data, senha: "", confirmarSenha: "" }
              : data
        const saved = await save.mutateAsync(payload).catch(() => null)
        if (saved) onOpenChange(false)
    })

    return (
        <Modal open={open} onOpenChange={onOpenChange} title={isEditMode ? "Editar Usuário" : "Cadastrar Usuário"} className="h-[min(90vh,44rem)] max-w-2xl">
            {/* O rodapé fica dentro do <form> (e não no `footer` do Modal) para "Cadastrar" ser o submit dele. */}
            <form ref={formRef} onSubmit={submit} className="flex h-full min-h-0 flex-col" noValidate>
                <Tabs
                    label="Seções do formulário"
                    items={[
                        { value: "geral", label: "Geral", hasError: tabsWithErrors.has("geral") },
                        { value: "perfis", label: "Perfis", hasError: tabsWithErrors.has("perfis") },
                        { value: "empresas", label: "Empresas e filiais", hasError: tabsWithErrors.has("empresas") },
                    ]}
                    value={activeTab}
                    onValueChange={(value) => setActiveTab(value as Tab)}
                    fullWidth
                    className="flex min-h-0 flex-1 flex-col"
                    listClassName="shrink-0 pt-1"
                >
                    {/* ÚNICA área que rola; o rodapé fica fora para o botão nunca sair da tela. */}
                    <div className="-mx-300 min-h-0 flex-1 overflow-y-auto px-300 py-4">
                        <AnimatePresence mode="wait">
                            {activeTab === "geral" && (
                                <TabsPanel value="geral" key="geral" forceMount>
                                    <motion.div {...tabMotionProps}>
                                        <UserGeneralTab
                                            form={form}
                                            user={user}
                                            isEditMode={isEditMode}
                                            isSelf={isSelf}
                                            inviteAvailability={invite.isError ? INVITE_CHECK_FAILED : invite.data}
                                        />
                                    </motion.div>
                                </TabsPanel>
                            )}

                            {activeTab === "perfis" && (
                                <TabsPanel value="perfis" key="perfis" forceMount>
                                    <motion.div {...tabMotionProps} className="space-y-2">
                                        <div data-invalid={errors.cargos ? "true" : undefined} className={cn("rounded-md", errors.cargos && INVALID_RING)}>
                                            <UserRoleSelect
                                                value={cargos}
                                                onChange={(next) => form.setValue("cargos", next, { shouldValidate: true, shouldDirty: true })}
                                                roles={roles.data}
                                                isLoading={roles.isLoading}
                                                readOnly={isSelf}
                                                readOnlyReason="Você não pode alterar os próprios perfis."
                                            />
                                        </div>
                                        <FieldError id="user-cargos-erro" error={errors.cargos?.message} />
                                    </motion.div>
                                </TabsPanel>
                            )}

                            {activeTab === "empresas" && (
                                <TabsPanel value="empresas" key="empresas" forceMount>
                                    <motion.div {...tabMotionProps} className="space-y-2">
                                        <p className="text-sm text-muted-foreground">
                                            Selecione as empresas que este usuário pode acessar e, opcionalmente, as regionais e filiais de cada uma.
                                        </p>
                                        <AllCompaniesNote visible={acessoTodasEmpresas} />
                                        <div data-invalid={errors.empresas ? "true" : undefined} className={cn("rounded-md", errors.empresas && INVALID_RING)}>
                                            <UserCompanyLinks
                                                companies={companies.data ?? []}
                                                value={empresas}
                                                onChange={(next) => form.setValue("empresas", next, { shouldDirty: true, shouldValidate: true })}
                                                roles={roles.data}
                                                rolesReadOnly={isSelf}
                                            />
                                        </div>
                                        <FieldError id="user-empresas-erro" error={errors.empresas?.message} />
                                    </motion.div>
                                </TabsPanel>
                            )}
                        </AnimatePresence>
                    </div>

                    <div className={cn(footerClasses, "-mx-300 border-t border-default")}>
                        <Button onClick={() => onOpenChange(false)} disabled={save.isPending}>
                            Cancelar
                        </Button>
                        {/* Botões distintos (key) + preventDefault: se o mesmo elemento virasse
                            "submit" durante o clique de avançar, o navegador enviaria o cadastro. */}
                        <Button
                            key={proximaEtapa ? "avancar" : "enviar"}
                            type={proximaEtapa ? "button" : "submit"}
                            onClick={
                                proximaEtapa
                                    ? (event) => {
                                          event.preventDefault()
                                          void avancarEtapa()
                                      }
                                    : undefined
                            }
                            appearance="primary"
                            isLoading={save.isPending}
                            disabled={!proximaEtapa && isEditMode && !form.formState.isDirty}
                        >
                            {proximaEtapa ? ROTULO_PROXIMA_ETAPA[proximaEtapa] : isEditMode ? "Salvar Alterações" : "Cadastrar"}
                        </Button>
                    </div>
                </Tabs>
            </form>
        </Modal>
    )
}
