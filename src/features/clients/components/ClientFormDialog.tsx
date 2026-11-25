"use client"

import { useEffect, useState } from "react"
import { useForm, type FieldErrors, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Modal, footerClasses } from "@/components/zaturno/modal"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { useFormTabErrors } from "@/components/crm/form-tab-errors"
import { useErrorFocus } from "@/hooks/useErrorFocus"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { cn } from "@/lib/zaturno/utils"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { useCompanyBranches, useCompanyHasBranches, useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { clientBranchChangeSchema, clientInputSchema, clientInputWithBranchSchema, type ClientData, type ClientInput } from "../schemas"
import type { ClientDetailDto } from "../types"
import { useChangeClientBranch, useCreateClient, useUpdateClient } from "../hooks/useClientMutations"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { branchChanged, type ClientFormContext, type ClientFormData, type ClientFormValues } from "./client-form-types"
import { ClientContactsTab, EMPTY_CONTACT } from "./ClientContactsTab"
import { ClientGeneralTab } from "./ClientGeneralTab"
import { ClientSystemTab } from "./ClientSystemTab"
import { buildCustomFieldValuesSchema, customFieldIssues } from "@/features/custom-fields/schemas"
import { useActiveCustomFields } from "@/features/custom-fields/hooks/useCustomFields"
import { ClientCustomFieldsTab } from "@/features/custom-fields/components/client/ClientCustomFieldsTab"
import { toFormValue } from "@/features/custom-fields/components/client/CustomFieldControl"
import type { CustomFieldDto } from "@/features/custom-fields/types"

type Tab = "geral" | "sistema" | "adicionais" | "contatos"

const EMPTY_ADDRESS = { logradouro: "", complemento: "", bairro: "", cep: "" }
const EMPTY: ClientFormValues = { tipoPessoa: "pj", documento: "", razaoSocial: "", nomeFantasia: null, cidade: "", uf: "", email: "", endereco: EMPTY_ADDRESS, filialId: null, vendedorId: null, contatos: [] }

/** Campos validados ao avançar de cada etapa do passo a passo de cadastro. */
const CAMPOS_POR_ETAPA: Partial<Record<Tab, (keyof ClientInput)[]>> = {
    geral: ["tipoPessoa", "documento", "razaoSocial", "nomeFantasia", "cidade", "uf", "email", "endereco"],
    sistema: ["filialId", "vendedorId"],
    adicionais: ["campos"],
}
const ROTULO_PROXIMA_ETAPA: Record<Exclude<Tab, "geral">, string> = { sistema: "Próximo: Sistema", adicionais: "Próximo: Adicionais", contatos: "Próximo: Contatos" }

const resolvers: Record<"comFilial" | "semFilial", Resolver<ClientInput, ClientFormContext, ClientData>> = {
    comFilial: zodResolver(clientInputWithBranchSchema),
    semFilial: zodResolver(clientInputSchema),
}

/**
 * Schema do cliente + os campos personalizados editáveis da empresa (obrigatórios exigidos) + o motivo da
 * troca de filial na edição (a mesma regra de `clientBranchChangeSchema`).
 */
const resolver: Resolver<ClientFormValues, ClientFormContext, ClientFormData> = async (values, context, options) => {
    const base = await resolvers[context?.possuiFiliais ? "comFilial" : "semFilial"](values, context, options as never)
    const errors: FieldErrors<ClientFormValues> = { ...(base.errors as FieldErrors<ClientFormValues>) }
    let data = base.values as ClientFormData
    const defs = context?.campos ?? []
    if (defs.length) {
        const parsed = buildCustomFieldValuesSchema(defs, { exigirObrigatorios: true }).safeParse(values.campos ?? {})
        if (parsed.success) data = { ...data, campos: parsed.data }
        else errors.campos = Object.fromEntries(Object.entries(customFieldIssues(parsed.error)).map(([chave, message]) => [chave, { type: "custom", message }])) as never
    }
    if (branchChanged(values, context?.filialAtual)) {
        const motivo = clientBranchChangeSchema.shape.motivo.safeParse(values.motivoFilial ?? "")
        if (motivo.success) data = { ...data, motivoFilial: motivo.data }
        else errors.motivoFilial = { type: "custom", message: motivo.error.issues[0]?.message ?? "Informe o motivo" }
    }
    return Object.keys(errors).length ? { values: {}, errors } : { values: data, errors: {} }
}

/** Valores do formulário para os campos editáveis (os travados não entram no envio). */
function formCampos(defs: CustomFieldDto[], current: ClientDetailDto["campos"]): Record<string, unknown> {
    return Object.fromEntries(defs.map((def) => [def.chave, toFormValue(def, current[def.chave])]))
}

/** Campos editáveis com valor gravado (os vazios não acusam "Preencha" ao abrir a edição). */
function savedFieldKeys(defs: CustomFieldDto[], current: ClientDetailDto["campos"]): Array<`campos.${string}`> {
    return defs.filter((def) => current[def.chave] !== null && current[def.chave] !== undefined && current[def.chave] !== "").map((def) => `campos.${def.chave}` as const)
}

/** Abas com erro, na ordem das abas. */
export function clientErrorTabs(errors: FieldErrors<ClientFormValues>): Tab[] {
    const tabs: Tab[] = []
    if (errors.tipoPessoa || errors.documento || errors.razaoSocial || errors.nomeFantasia || errors.cidade || errors.uf || errors.email || errors.endereco) tabs.push("geral")
    if (errors.filialId || errors.vendedorId || errors.motivoFilial) tabs.push("sistema")
    if (errors.campos && Object.keys(errors.campos).length) tabs.push("adicionais")
    if (errors.contatos) tabs.push("contatos")
    return tabs
}

/** Campos que o servidor pode apontar ao salvar (ex.: filial inexistente, vendedor sem acesso, celular de outro cliente em `contatos.<n>.celular`). */
const SERVER_FIELDS = ["tipoPessoa", "documento", "razaoSocial", "nomeFantasia", "filialId", "vendedorId", "email", "contatos"] as const

interface ClientFormDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Cliente em edição; ausente = cadastro. */
    client?: ClientDetailDto
    /** Chamado com o cliente criado (ex.: vincular contato não identificado). */
    onCreated?: (client: ClientDetailDto) => void
    /** Pré-preenche o primeiro contato (ex.: celular de um contato não identificado). */
    initialContact?: { nome?: string; celular?: string }
    /**
     * Nova conversa: filial e vendedor pré-preenchidos com os de quem cadastra e limitados ao escopo
     * dele (carteira restrita → só ele como vendedor, travado). O servidor também confere.
     */
    placement?: ScopedPlacement
}

export interface ScopedPlacement {
    /** Filiais do usuário na empresa: a primeira dentro do escopo é a sugerida (uma só no escopo é escolhida). */
    filiais: string[]
    vendedorId: string | null
    /** Só estes vendedores (carteira restrita); `null` = todos os membros. */
    vendedores: string[] | null
}

/**
 * Cadastro e edição de cliente em abas, no padrão do formulário de usuário: Geral (pessoa
 * física/jurídica) | Sistema (filial, se houver — na edição, trocá-la exige `clients.branch.edit` e o
 * motivo —, e vendedor) | Contatos (só no cadastro — na
 * edição, contatos são geridos na ficha). Passo a passo ao cadastrar, salto para a aba com erro.
 * Cadastrar cria o CLIENTE — nunca o lead.
 */
export function ClientFormDialog({ open, onOpenChange, client, onCreated, initialContact, placement }: ClientFormDialogProps) {
    const isEditMode = client !== undefined
    const [activeTab, setActiveTab] = useState<Tab>("geral")
    const { can } = usePermissions()
    // Na edição, a filial já preenchida só troca com a permissão (e o motivo); sem ela, fica travada.
    const canChangeBranch = can("clients.branch.edit")
    // Quem troca a filial pode mandar o cliente para qualquer filial ativa (não só as do seu escopo).
    const branches = useCompanyBranches(isEditMode && canChangeBranch ? "transfer" : "clients")
    const hasBranches = useCompanyHasBranches()
    const members = useCompanyMembers(open)
    const create = useCreateClient()
    const update = useUpdateClient(client?.id ?? "")
    const changeBranch = useChangeClientBranch(client?.id ?? "")
    const filialAtual = client && canChangeBranch ? client.filialId : undefined
    const possuiFiliais = hasBranches.data === true
    const customFields = useActiveCustomFields("clientes", open)
    // Cliente que veio da fonte dona: os campos "da fonte" ficam só para leitura (o servidor confere).
    const lockedSource = client?.externo?.fonte ?? null
    // Tipo de pessoa e documento travam só quando o cliente já tem documento; sem ele, os dois podem ser preenchidos (ZC-43).
    const lockIdentity = Boolean(client?.documento)
    const allDefs = customFields.data ?? []
    const editableDefs = allDefs.filter((def) => !(lockedSource && def.preenchidoPor === "fonte"))
    const hasCustomFields = allDefs.length > 0
    // `context` é atualizado a cada render pelo react-hook-form: o schema acompanha a empresa.
    const form = useForm<ClientFormValues, ClientFormContext, ClientFormData>({
        context: { possuiFiliais, campos: editableDefs, filialAtual },
        resolver,
        defaultValues: EMPTY,
        mode: "onChange",
    })
    const scoped = Boolean(placement) && !isEditMode
    const allowedSellers = scoped ? (placement?.vendedores ?? null) : null
    const scopedMembers = allowedSellers ? (members.data ?? []).filter((member) => allowedSellers.includes(member.id)) : (members.data ?? [])
    const branchOptions = branches.data ?? []
    const filialPadrao = branchOptions.length === 1 ? branchOptions[0]!.id : ((placement?.filiais ?? []).find((id) => branchOptions.some((branch) => branch.id === id)) ?? null)
    const vendedorPadrao = placement?.vendedorId && scopedMembers.some((member) => member.id === placement.vendedorId) ? placement.vendedorId : null
    const { errors, submitCount } = form.formState
    const isPending = create.isPending || update.isPending || changeBranch.isPending
    const { ref: formRef, focusError } = useErrorFocus()
    // Salvar com erro em outra aba abre a aba e leva o foco ao primeiro campo com erro.
    const tabsWithErrors = useFormTabErrors({ errors, submitCount, tabsWithErrors: clientErrorTabs, activeTab, setActiveTab, focusError })

    /** Erro de campo devolvido pelo servidor: aparece no campo (na aba dele), com o foco nele. */
    const showServerErrors = (error: unknown) => {
        if (!applyServerFieldErrors(form.setError, error, SERVER_FIELDS)) return
        const target = clientErrorTabs(form.formState.errors)[0]
        if (target) setActiveTab(target)
        focusError()
    }

    useEffect(() => {
        if (!open) return
        const timer = setTimeout(() => setActiveTab("geral"), 0)
        if (client) {
            form.reset({
                tipoPessoa: client.tipoPessoa,
                documento: client.documento ?? "",
                // PJ cadastrada só com a fantasia: a razão social gravada é cópia dela e abre vazia (renomear a fantasia renomeia o cliente).
                razaoSocial: client.tipoPessoa === "pj" && !client.externo && client.nomeFantasia && client.razaoSocial === client.nomeFantasia ? "" : client.razaoSocial,
                nomeFantasia: client.nomeFantasia,
                cidade: client.cidade,
                uf: (client.uf || "") as ClientInput["uf"],
                email: client.email ?? "",
                endereco: client.endereco ?? EMPTY_ADDRESS,
                filialId: client.filialId,
                vendedorId: client.vendedorId,
                contatos: [],
                campos: formCampos(editableDefs, client.campos),
                motivoFilial: "",
            })
            // Valor gravado fora da regra (ex.: negativo) já abre com o erro no campo; salvar exige corrigir ou limpar.
            const filled = savedFieldKeys(editableDefs, client.campos)
            if (filled.length) void form.trigger(filled)
            return () => clearTimeout(timer)
        }
        const contatos = initialContact ? [{ ...EMPTY_CONTACT, nome: initialContact.nome ?? "", celular: initialContact.celular ?? "", principal: true }] : []
        form.reset({ ...EMPTY, contatos, campos: formCampos(editableDefs, {}) })
        return () => clearTimeout(timer)
        // eslint-disable-next-line react-hooks/exhaustive-deps -- os campos entram quando a lista chega (customFields.data)
    }, [open, client, initialContact, form, customFields.data])

    // Cadastro no escopo: preenche filial e vendedor quando as listas chegam (sem apagar o que já foi escolhido).
    useEffect(() => {
        if (!open || !scoped) return
        if (possuiFiliais && filialPadrao && !form.getValues("filialId")) form.setValue("filialId", filialPadrao, { shouldValidate: submitCount > 0 })
        if (vendedorPadrao && !form.getValues("vendedorId")) form.setValue("vendedorId", vendedorPadrao, { shouldValidate: submitCount > 0 })
    }, [open, scoped, possuiFiliais, filialPadrao, vendedorPadrao, form, submitCount])

    const etapas: Tab[] = isEditMode ? [] : hasCustomFields ? ["geral", "sistema", "adicionais", "contatos"] : ["geral", "sistema", "contatos"]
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
        if (client) {
            const { tipoPessoa, contatos: _contatos, motivoFilial, ...base } = data
            void _contatos
            // O tipo só vai quando pode mudar (cliente sem documento); com documento, o servidor recusaria a troca.
            const rest = lockIdentity ? base : { ...base, tipoPessoa }
            // Grava os dados com a filial atual e depois troca a filial (com o motivo): a nova pode ficar
            // fora do escopo de quem edita, e aí o cliente não seria mais encontrado para gravar o resto.
            const moving = branchChanged(rest, filialAtual)
            const saved = await update.mutateAsync(moving ? { ...rest, filialId: client.filialId } : rest).catch((error: unknown) => void showServerErrors(error))
            if (!saved) return
            if (moving && !(await changeBranch.mutateAsync({ filialId: rest.filialId!, motivo: motivoFilial ?? "" }).catch((error: unknown) => void showServerErrors(error)))) return
            onOpenChange(false)
            return
        }
        const created = await create.mutateAsync(data).catch((error: unknown) => void showServerErrors(error))
        if (!created) return
        onCreated?.(created)
        onOpenChange(false)
    })

    const tabItems = [
        { value: "geral", label: "Geral", hasError: tabsWithErrors.has("geral") },
        { value: "sistema", label: "Sistema", hasError: tabsWithErrors.has("sistema") },
        ...(hasCustomFields ? [{ value: "adicionais", label: "Adicionais", hasError: tabsWithErrors.has("adicionais") }] : []),
        ...(!isEditMode ? [{ value: "contatos", label: "Contatos", hasError: tabsWithErrors.has("contatos") }] : []),
    ]

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            icon={isEditMode ? "pencil" : "user-plus"}
            title={isEditMode ? "Editar cliente" : "Novo cliente"}
            description={isEditMode ? "Os contatos do cliente são gerenciados na ficha." : "O cadastro cria o cliente. O lead entra no funil apenas pelo disparo de campanha."}
            className="h-[min(90vh,44rem)] max-w-2xl"
        >
            {/* O rodapé fica dentro do <form> (e não no `footer` do Modal) para "Cadastrar cliente" ser o submit dele. */}
            <form ref={formRef} onSubmit={submit} className="flex h-full min-h-0 flex-col" noValidate>
                <Tabs
                    label="Seções do formulário"
                    items={tabItems}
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
                                        <ClientGeneralTab form={form} lockIdentity={lockIdentity} lockSource={client?.externo?.fonte} />
                                    </motion.div>
                                </TabsPanel>
                            )}
                            {activeTab === "sistema" && (
                                <TabsPanel value="sistema" key="sistema" forceMount>
                                    <motion.div {...tabMotionProps}>
                                        <ClientSystemTab form={form} possuiFiliais={possuiFiliais} branches={branchOptions} members={scopedMembers} lockBranch={Boolean(client && (client.filialId || client.externo) && !canChangeBranch)} filialAtual={filialAtual} lockSeller={Boolean(allowedSellers)} />
                                    </motion.div>
                                </TabsPanel>
                            )}
                            {hasCustomFields && activeTab === "adicionais" && (
                                <TabsPanel value="adicionais" key="adicionais" forceMount>
                                    <motion.div {...tabMotionProps}>
                                        <ClientCustomFieldsTab control={form.control as never} errors={errors} defs={allDefs} lockedSource={lockedSource} current={client?.campos ?? {}} />
                                    </motion.div>
                                </TabsPanel>
                            )}
                            {!isEditMode && activeTab === "contatos" && (
                                <TabsPanel value="contatos" key="contatos" forceMount>
                                    <motion.div {...tabMotionProps}>
                                        <ClientContactsTab form={form} />
                                    </motion.div>
                                </TabsPanel>
                            )}
                        </AnimatePresence>
                    </div>

                    <div className={cn(footerClasses, "-mx-300 border-t border-default")}>
                        <Button onClick={() => onOpenChange(false)} disabled={isPending}>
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
                            isLoading={isPending}
                            disabled={hasBranches.isLoading || (!proximaEtapa && isEditMode && !form.formState.isDirty)}
                        >
                            {proximaEtapa ? ROTULO_PROXIMA_ETAPA[proximaEtapa] : isEditMode ? "Salvar alterações" : "Cadastrar cliente"}
                        </Button>
                    </div>
                </Tabs>
            </form>
        </Modal>
    )
}
