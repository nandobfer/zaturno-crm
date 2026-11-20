"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { learningApi } from "./learning-api"
import { learningKeys } from "./learning-keys"

const STALE = 30_000

export const useCategories = () => useQuery({ queryKey: learningKeys.categories(), queryFn: learningApi.categories, staleTime: STALE })
export const useCourses = () => useQuery({ queryKey: learningKeys.courses(), queryFn: learningApi.courses, staleTime: STALE })
export const useCourse = (slug: string) =>
    useQuery({ queryKey: learningKeys.course(slug), queryFn: () => learningApi.course(slug), staleTime: STALE, retry: false, placeholderData: keepPreviousData })
export const useLessons = (slug: string, enabled = true) => useQuery({ queryKey: learningKeys.lessons(slug), queryFn: () => learningApi.lessons(slug), enabled, staleTime: STALE })
export const useAccessOptions = () => useQuery({ queryKey: learningKeys.accessOptions(), queryFn: learningApi.accessOptions, staleTime: 60_000 })
/**
 * Cursos do perfil para o formulário de Perfis. Sempre busca de novo ao abrir (`refetchOnMount: "always"`): o
 * formulário só começa a partir de dado atualizado, nunca de um cache antigo (veja `useRoleLearningCourses`).
 */
export const useRoleCourses = (roleId: string | undefined) =>
    useQuery({ queryKey: learningKeys.roleCourses(roleId ?? ""), queryFn: () => learningApi.roleCourses(roleId!), enabled: Boolean(roleId), staleTime: STALE, refetchOnMount: "always" })
