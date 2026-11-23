"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Alert } from "@/components/zaturno/alert"
import { Checkbox, CheckboxGroup } from "@/components/zaturno/checkbox"
import { enforceScopeDependencies, SCOPE_DEPENDENCIES, SCOPE_NAMES, scopes, type ScopeName } from "@/lib/permissions/scopes"

interface RoleScopeSelectorProps {
    /** Escopos que o perfil restringe. */
    value: readonly string[]
    onChange: (next: ScopeName[]) => void
    disabled?: boolean
    /** Escopos sempre marcados e travados (perfis da empresa restringem `empresa`, ZC-26). */
    lockedScopes?: readonly ScopeName[]
}

/**
 * Seletor dos escopos de dados do perfil — substitui o interruptor "Restrição por Filial" do
 * Smart Desk. Um checkbox por escopo declarado em `src/lib/permissions/scopes.ts`, com rótulo e
 * explicação vindos da própria definição. Marcar = o perfil RESTRINGE aquele escopo.
 * Escopo com dependência (`filial` → `empresa`) só habilita com o requisito marcado; desmarcar
 * o requisito desmarca o dependente.
 */
export function RoleScopeSelector({ value, onChange, disabled, lockedScopes = [] }: RoleScopeSelectorProps) {
    const selecionados = new Set(value)

    const toggle = (name: ScopeName, checked: boolean) => {
        const next = new Set(selecionados)
        if (checked) next.add(name)
        else next.delete(name)
        // Ordem da declaração, só escopos conhecidos e sem dependente órfão.
        onChange(enforceScopeDependencies([...next]))
    }

    return (
        <div className="space-y-3 rounded-lg border border-default bg-surface-sunken p-4">
            <CheckboxGroup label="Escopos de dados" helperText="Restringe quais registros os membros deste perfil enxergam nas telas da empresa">
                {SCOPE_NAMES.map((name) => {
                    const def = scopes.defs[name]
                    const requisito = SCOPE_DEPENDENCIES[name]
                    const bloqueado = requisito !== undefined && !selecionados.has(requisito)
                    const travado = lockedScopes.includes(name)
                    return (
                        <Checkbox
                            key={name}
                            id={`escopo-${name}`}
                            label={`Restringir por ${def.label.toLowerCase()}`}
                            helperText={
                                <>
                                    {def.description}
                                    {bloqueado && requisito && <> — exige a restrição por {scopes.defs[requisito].label.toLowerCase()}</>}
                                    {travado && (name === "empresa" ? <> — sempre ligado nos perfis da empresa</> : <> — você tem essa restrição, então o perfil também precisa ter</>)}
                                </>
                            }
                            checked={travado || selecionados.has(name)}
                            onCheckedChange={(checked) => toggle(name, checked === true)}
                            disabled={disabled || bloqueado || travado}
                        />
                    )
                })}
            </CheckboxGroup>

            <AnimatePresence initial={false}>
                {!selecionados.has("empresa") && (
                    <motion.div
                        key="aviso-empresa"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="overflow-hidden"
                    >
                        <Alert role="note" appearance="information">
                            Membros deste perfil acessam <strong>todas as empresas ativas</strong>, mesmo sem vínculo.
                        </Alert>
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence initial={false}>
                {selecionados.has("filial") && (
                    <motion.div
                        key="aviso-filial"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="overflow-hidden"
                    >
                        <Alert role="note" appearance="warning">
                            Com a restrição por filial, membros <strong>sem filial vinculada</strong> em uma empresa não
                            veem nenhum dado restrito por filial nela.
                        </Alert>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
