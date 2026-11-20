"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { catalog, WILDCARD } from "@/lib/permissions/catalog"
import { scopes } from "@/lib/permissions/scopes"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import { roleSchema, type RoleFormData } from "../schemas/role.schema"
import type { IRole } from "../types"
import { useRoles } from "./useRoles"

interface UseRoleFormProps {
    role?: IRole // modo edição
    onSuccess?: () => void | Promise<void>
    onError?: (error: Error) => void
}

const defaultRoleData: RoleFormData = {
    nome: "",
    descricao: "",
    cor: "cinza",
    permissoes: [],
    // Perfil novo nasce restrito às empresas vinculadas (desmarcar = acesso a todas).
    escopos: ["empresa"],
    ativo: true,
}

/**
 * Descarta chave que não existe mais no catálogo: a `PermissionTree` itera o catálogo, então uma
 * chave órfã seria invisível e deixaria o perfil insalvável.
 */
function apenasChavesConhecidas(permissoes: readonly string[]): string[] {
    return permissoes.filter((key) => key === WILDCARD || catalog.isKnownKey(key))
}

/**
 * Formulário de perfil: react-hook-form + o mesmo schema Zod da API (copiado do Smart Desk).
 * `permissoes` e `escopos` não têm `register` — são arrays editados pela árvore e pelo seletor de
 * escopos, lidos com `watch` e escritos com `setValue`.
 */
export function useRoleForm({ role, onSuccess, onError }: UseRoleFormProps = {}) {
    const { createRole, updateRole } = useRoles()

    const form = useForm<RoleFormData>({
        resolver: zodResolver(roleSchema) as never,
        defaultValues: defaultRoleData,
    })

    const onSubmit = async (data: RoleFormData) => {
        try {
            if (role) {
                const update = role.slug === ADMIN_ROLE_SLUG ? { nome: data.nome, descricao: data.descricao, cor: data.cor } : data
                await updateRole.mutateAsync({ id: role._id, data: update })
            } else {
                await createRole.mutateAsync(data)
                form.reset(defaultRoleData)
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
                      permissoes: apenasChavesConhecidas(role.permissoes ?? []),
                      escopos: scopes.sanitize(role.escopos ?? []),
                      ativo: role.ativo,
                  }
                : defaultRoleData,
        )
    }, [role, form])

    return {
        ...form,
        // Com erro, o formulário marca os campos, abre a aba e foca o primeiro erro (`useFormTabErrors`).
        onSubmit: form.handleSubmit(onSubmit),
        isSubmitting: createRole.isPending || updateRole.isPending,
        isEditMode: !!role,
    }
}
