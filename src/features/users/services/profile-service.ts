import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { getCompanyLogoUrl } from "@/lib/companies/logo"
import { logger } from "@/lib/logger"
import { deleteFile, getUploadUrl, headFile } from "@/lib/storage/s3"
import { isUserPhotoKey, userPhotoKey } from "@/lib/storage/keys"
import { MAX_PHOTO_BYTES, PHOTO_EXTENSIONS, PHOTO_INVALID, PHOTO_MIMES } from "../constants"
import type { MyProfileData, PhotoConfirm, PhotoPresign } from "../schemas"
import { saveUserPhone } from "./user-phone-service"

/**
 * "Meu perfil" (#298): a pessoa mantém o PRÓPRIO nome, celular e foto. Sempre de quem está
 * logado (`auth.userId`/`authId`), inclusive no "visualizar como", e sem folha de permissão.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

async function loadProfile(actor: Actor) {
    await dbConnect()
    const profile = await User.findById(actor.userId).select("authId nome telefone fotoKey").lean()
    if (!profile) throw new DomainError(404, "Usuário não encontrado")
    return profile
}

async function audit(actor: Actor, antes: Record<string, unknown>, depois: Record<string, unknown>) {
    await recordAudit({ userId: actor.userId, authId: actor.authId, entidade: "Usuario", entidadeId: actor.userId, acao: "ATUALIZAR", antes, depois })
}

/** Nome e celular (só no CRM, `users.telefone`). */
export async function updateMyProfile(actor: Actor, input: MyProfileData): Promise<{ nome: string; telefone: string }> {
    const profile = await loadProfile(actor)
    const antes: Record<string, unknown> = {}
    const depois: Record<string, unknown> = {}
    if (await saveUserPhone(profile, input.telefone)) {
        antes.telefone = profile.telefone ?? ""
        depois.telefone = input.telefone
    }
    if (input.nome !== profile.nome) {
        await User.updateOne({ _id: profile._id }, { $set: { nome: input.nome } })
        antes.nome = profile.nome
        depois.nome = input.nome
    }
    if (Object.keys(depois).length > 0) await audit(actor, antes, depois)
    return { nome: input.nome, telefone: input.telefone }
}

/** PUT assinado direto ao bucket (STD-038): o servidor só emite a URL e depois confere o arquivo. */
export async function presignMyPhoto(actor: Actor, input: PhotoPresign): Promise<{ uploadUrl: string; key: string }> {
    const key = userPhotoKey(actor.userId, PHOTO_EXTENSIONS[input.mimeType])
    return { uploadUrl: await getUploadUrl(key, input.mimeType, 900, "browser", input.tamanho), key }
}

async function removeQuietly(key: string | null | undefined) {
    if (!key) return
    await deleteFile(key).catch((error: unknown) => logger.warn({ err: error, key }, "[users] Falha ao apagar a foto antiga do storage"))
}

/** Confere no storage o arquivo enviado (tamanho e tipo); fora da regra, apaga e recusa (422). */
async function assertStoredPhoto(key: string) {
    const head = await headFile(key).catch(() => null)
    if (!head) throw new DomainError(422, PHOTO_INVALID, "FILE_NOT_FOUND")
    const size = head.contentLength ?? 0
    const type = (head.contentType ?? "").toLowerCase()
    if (size <= 0 || size > MAX_PHOTO_BYTES || !(PHOTO_MIMES as readonly string[]).includes(type)) {
        await removeQuietly(key)
        throw new DomainError(422, PHOTO_INVALID, "FILE_INVALID")
    }
}

/** Grava a foto enviada (só chave do próprio usuário) e apaga a anterior. Devolve a URL assinada para exibir. */
export async function confirmMyPhoto(actor: Actor, input: PhotoConfirm): Promise<{ fotoUrl: string }> {
    if (!isUserPhotoKey(input.key, actor.userId)) throw new DomainError(400, "Arquivo inválido", "INVALID_KEY")
    const profile = await loadProfile(actor)
    await assertStoredPhoto(input.key)
    await User.updateOne({ _id: profile._id }, { $set: { fotoKey: input.key } })
    if (profile.fotoKey !== input.key) await removeQuietly(profile.fotoKey)
    await audit(actor, { foto: profile.fotoKey ? "enviada" : "sem foto" }, { foto: profile.fotoKey ? "trocada" : "enviada" })
    return { fotoUrl: (await getCompanyLogoUrl(input.key)) ?? "" }
}

export async function removeMyPhoto(actor: Actor): Promise<void> {
    const profile = await loadProfile(actor)
    if (!profile.fotoKey) return
    await User.updateOne({ _id: profile._id }, { $set: { fotoKey: "" } })
    await removeQuietly(profile.fotoKey)
    await audit(actor, { foto: "enviada" }, { foto: "sem foto" })
}
