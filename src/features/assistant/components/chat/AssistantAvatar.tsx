"use client"

import { cn } from "@/lib/utils"
import { assistantAvatarCircleClass, avatarMarkHeight, avatarMarkWidth, avatarTone, type AssistantAvatarSettings } from "../../avatar"
import { AssistantMark } from "../AssistantMark"

/**
 * Avatar das respostas do assistente (ZC-32): o círculo configurável em Integrações › IA › Agente Assistente ›
 * Geral com a marca do Zaturno dentro. Decorativo (`aria-hidden`): o nome acessível continua sendo o do chat e o
 * da mensagem. Usado pela mensagem e pela prévia da configuração, para as duas não divergirem.
 */
export function AssistantAvatar({ avatar, className }: { avatar: AssistantAvatarSettings; className?: string }) {
    return (
        <span
            aria-hidden
            data-testid="assistant-avatar"
            data-size={avatar.size}
            className={cn("flex shrink-0 items-center justify-center rounded-full", assistantAvatarCircleClass(avatar), className)}
            style={{ width: avatar.size, height: avatar.size, marginTop: avatar.offsetY, opacity: avatar.opacity / 100 }}
        >
            {/* Caixa da marca com largura definida: um ícone enviado com outra proporção é encaixado, nunca cortado. */}
            <span className="flex items-center justify-center" style={{ width: avatarMarkWidth(avatar), height: avatarMarkHeight(avatar) }}>
                <AssistantMark height={avatarMarkHeight(avatar)} minHeight={0} tone={avatarTone(avatar)} className="h-full w-full" logoClassName="max-h-full max-w-full object-contain" />
            </span>
        </span>
    )
}
