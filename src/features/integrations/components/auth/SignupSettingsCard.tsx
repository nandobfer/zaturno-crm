"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Alert } from "@/components/zaturno/alert"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Select } from "@/components/zaturno/select"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { SignupSettingsDto } from "@/features/auth/services/signup-settings"
import { useSaveSignupSettings, useSignupSettings } from "../../hooks/useSignupSettings"
import { cardMotion } from "../detail/draft"

/** Valor do seletor para "sem perfil padrão" (o Radix não aceita `value=""`). */
export const NO_DEFAULT_ROLE = "__sem_perfil__"

const noticeMotion = { initial: { opacity: 0, y: -4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -4 }, transition: { duration: 0.18 } }

function SignupForm({ settings, canEdit }: { settings: SignupSettingsDto; canEdit: boolean }) {
    const save = useSaveSignupSettings()
    const [selected, setSelected] = useState(settings.defaultRoleId ?? NO_DEFAULT_ROLE)
    const [confirmClose, setConfirmClose] = useState(false)
    const current = settings.defaultRoleId ?? NO_DEFAULT_ROLE
    const role = settings.roleOptions.find((item) => item.id === selected)
    const dirty = selected !== current

    const persist = () => save.mutateAsync({ defaultRoleId: selected === NO_DEFAULT_ROLE ? null : selected, version: settings.version })

    return (
        <div className="flex flex-col gap-4">
            <Select
                id="auth-default-role"
                label="Perfil padrão de novos usuários"
                value={selected}
                onValueChange={setSelected}
                disabled={!canEdit || save.isPending}
                helperText="Aplica-se ao cadastro pela tela de entrada (Criar conta) e ao primeiro login com Google."
                options={[
                    { value: NO_DEFAULT_ROLE, label: "Sem perfil — cadastro indisponível" },
                    ...settings.roleOptions.map((item) => ({ value: item.id, label: item.nome })),
                ]}
            />
            <AnimatePresence initial={false} mode="wait">
                {!settings.termosPublicados && selected !== NO_DEFAULT_ROLE ? (
                    <motion.div key="sem-termos" {...noticeMotion}>
                        <Alert appearance="warning" title="Cadastro fechado">
                            Publique os termos de uso e a política de privacidade na integração Termos e privacidade para abrir os novos cadastros.
                        </Alert>
                    </motion.div>
                ) : selected === NO_DEFAULT_ROLE ? (
                    <motion.div key="fechado" {...noticeMotion}>
                        <Alert appearance="warning" title="Cadastro fechado">
                            Sem perfil padrão válido, novos cadastros (Criar conta e primeiro login com Google) ficam bloqueados.
                        </Alert>
                    </motion.div>
                ) : role?.todasEmpresas ? (
                    <motion.div key="todas" {...noticeMotion}>
                        <Alert appearance="warning" title="Acesso a todas as empresas">
                            O perfil {role.nome} não restringe o escopo empresa: quem se cadastrar sozinho verá todas as empresas ativas.
                        </Alert>
                    </motion.div>
                ) : null}
            </AnimatePresence>
            {canEdit && (
                <div className="flex justify-end gap-2">
                    <Button onClick={() => setSelected(current)} disabled={!dirty || save.isPending}>
                        Desfazer
                    </Button>
                    <Button
                        appearance="primary"
                        isLoading={save.isPending}
                        disabled={!dirty}
                        onClick={() => (selected === NO_DEFAULT_ROLE ? setConfirmClose(true) : void persist().catch(() => undefined))}
                    >
                        Salvar
                    </Button>
                </div>
            )}
            <ConfirmDialog
                open={confirmClose}
                onOpenChange={setConfirmClose}
                title="Fechar novos cadastros?"
                description="Sem perfil padrão, ninguém consegue criar conta pela tela de entrada nem entrar pela primeira vez com o Google. Quem já tem conta continua entrando."
                confirmLabel="Fechar cadastros"
                appearance="danger"
                onConfirm={async () => {
                    await persist()
                }}
                errorMessage="Não foi possível salvar. Tente novamente."
            />
        </div>
    )
}

/**
 * "Cadastro de novos usuários" na integração Autenticação: o perfil padrão concedido a quem se
 * cadastra sozinho ou entra pela primeira vez com o Google (sem perfil = cadastro fechado).
 */
export function SignupSettingsCard() {
    const { can } = usePermissions()
    const allowed = can("integrations.auth.view")
    const query = useSignupSettings(allowed)
    if (!allowed) return null

    return (
        <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.05 }}>
            <Card title="Cadastro de novos usuários" description="Perfil dado a quem cria a própria conta. As empresas são vinculadas depois, em Administração › Usuários.">
                <AnimatePresence mode="wait" initial={false}>
                    {query.isLoading ? (
                        <motion.div key="loading">
                            <Skeleton shape="rect" height="3rem" />
                        </motion.div>
                    ) : query.isError || !query.data ? (
                        <motion.div key="error">
                            <ErrorState title="Não foi possível carregar o cadastro de novos usuários" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                        </motion.div>
                    ) : (
                        <motion.div key={`form-${query.data.version}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
                            <SignupForm settings={query.data} canEdit={can("integrations.auth.edit")} />
                        </motion.div>
                    )}
                </AnimatePresence>
            </Card>
        </motion.div>
    )
}
