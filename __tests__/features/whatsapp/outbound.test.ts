import { describe, expect, it } from 'vitest'
import { sendOutbound, WHATSAPP_IN_DEVELOPMENT } from '@/features/whatsapp/outbound'

describe('envio pelo WhatsApp (em desenvolvimento)', () => {
  it('nunca envia nem lança: devolve falha definitiva com o código de em desenvolvimento', async () => {
    const result = await sendOutbound({ to: '5541999990000', payload: { type: 'text', text: 'Olá' }, idempotencyKey: 'k1', messageId: 'm1', companyId: 'c1' })
    expect(result).toEqual({ status: 'failed', errorCode: WHATSAPP_IN_DEVELOPMENT, errorMessage: 'Envio pelo WhatsApp em desenvolvimento', retryable: false })
  })
})
