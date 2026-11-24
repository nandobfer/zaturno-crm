/**
 * Nome de um número de WhatsApp nas telas (regra da origem, ZC-37): rótulo → nome verificado → número de
 * exibição → Phone number ID. Módulo PURO (tela e servidor).
 */
export interface NumberTitleSource {
    rotulo?: string | null
    verifiedName?: string | null
    displayPhoneNumber?: string | null
    phoneNumberId: string
}

export function numberTitle(number: NumberTitleSource): string {
    return number.rotulo?.trim() || number.verifiedName || number.displayPhoneNumber || number.phoneNumberId
}
