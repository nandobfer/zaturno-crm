"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { catalog, WILDCARD } from "@/lib/permissions/catalog"
import { stripCompanyForbiddenKeys } from "@/lib/permissions/company-role-tree"
import { scopes } from "@/lib/permissions/scopes"
import { companyRoleSchema, type CompanyRoleFormData } from "../schemas"
import type { CompanyRoleDto } from "../types"
import { useCompanyRoles } from "./useCompanyRoles"

interface UseCompanyRoleFormProps {
    role?: CompanyRoleDto
    onSuccess?: () => void | Promise<void>
    onError?: (error: Error) => void
}

const defaultData: CompanyRoleFormData = {
    nome: "",
    descricao: "",
    cor: "cinza",
    permissoes: [],
    // Perfil da empresa sempre restringe `empresa` (D1).
    escopos: ["empresa"],
    ativo: true,
}

/**
 * Formulário de perfil da EMPRESA: react-hook-form + o mesmo schema Zod da API (`companyRoleSchema`). Todas as chaves
 * do perfil ficam no formulário — inclusive as que quem edita não vê na árvore — para que salvar as MANTENHA (P3).
 */
export function useCompanyRoleForm({ role, onSuccess, onError }: UseCompanyRoleFormProps = {}) {
    const { createRole, updateRole } = useCompanyRoles()
    const form = useForm<CompanyRoleFormData>({ resolver: zodResolver(companyRoleSchema) as never, defaultValues: defaultData })

    const onSubmit = async (data: CompanyRoleFormData) => {
        try {
            if (role) await updateRole.mutateAsync({ id: role._id, data })
            else {
                await createRole.mutateAsync(data)
                form.reset(defaultData)
            }
            await onSuccess?.()
        } catch (error) {
            onError?.(error as Error)
        }
    }

    useEffect(() => {
        form.reset(
            role
                ? {
                      nome: role.nome,
                      descricao: role.descricao || "",
                      cor: role.cor,
                      // Chaves de Administração/Integrações e `*` não existem num perfil da empresa (o servidor também as
                      // tira ao gravar); `*` só aparece no perfil do dono, em leitura, para a árvore mostrar "todas".
                      permissoes:
                          role.origem === "dono"
                              ? (role.permissoes ?? []).filter((key) => key === WILDCARD || catalog.isKnownKey(key))
                              : stripCompanyForbiddenKeys((role.permissoes ?? []).filter((key) => catalog.isKnownKey(key))),                      escopos: scopes.sanitize(["empresa", ...(role.escopos ?? [])]),
                      ativo: role.ativo,
                  }
                : defaultData,
        )
    }, [role, form])

    return {
        ...form,
        onSubmit: form.handleSubmit(onSubmit),
        isSubmitting: createRole.isPending || updateRole.isPending,
    }
}
