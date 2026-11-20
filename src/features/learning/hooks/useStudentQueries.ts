"use client"

import { useQuery } from "@tanstack/react-query"
import { studentApi, type HomeParams } from "./student-api"
import { studentKeys } from "./learning-keys"

/**
 * Consultas da área dos alunos. A visibilidade é decidida no servidor a cada consulta; aqui só se refaz ao voltar o
 * foco, ao reconectar e quando o tempo real avisa (`useStudentRealtime`). 404 não é repetido (curso não liberado).
 */
const STALE = 15_000

const retryUnlessNotFound = (count: number, error: unknown) => {
    const status = (error as { response?: { status?: number } } | null)?.response?.status
    return status !== 404 && count < 2
}

export const useStudentCatalog = () => useQuery({ queryKey: studentKeys.catalog(), queryFn: studentApi.catalog, staleTime: STALE, refetchOnWindowFocus: true })

export const useStudentHome = (params: HomeParams) =>
    useQuery({ queryKey: studentKeys.home(params.empresa ?? null, params.tela ?? null), queryFn: () => studentApi.home(params), staleTime: STALE, refetchOnWindowFocus: true })

export const useStudentCourse = (slug: string) =>
    useQuery({ queryKey: studentKeys.course(slug), queryFn: () => studentApi.course(slug), staleTime: STALE, retry: retryUnlessNotFound, refetchOnWindowFocus: true })

export const useStudentLesson = (slug: string, aulaId: string) =>
    useQuery({
        queryKey: studentKeys.lesson(slug, aulaId),
        queryFn: () => studentApi.lesson(slug, aulaId),
        // A URL assinada dura horas: não refaz sozinha enquanto a pessoa assiste (só ao expirar ou ao avisar o tempo real).
        staleTime: 5 * 60_000,
        retry: retryUnlessNotFound,
        refetchOnWindowFocus: false,
    })

export const useStudentCompleted = () => useQuery({ queryKey: studentKeys.completed(), queryFn: studentApi.completed, staleTime: STALE, refetchOnWindowFocus: true })
