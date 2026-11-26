import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { companyCtx } from '../../helpers/auth'

/**
 * ZC-47: campanhas só saem pela Meta API. Id de instância de WhatsApp Web (tela, API, MCP ou payload manipulado) é
 * recusado com 422 `CAMPAIGN_REQUIRES_META_NUMBER`; número da Meta segue a regra de antes.
 */

const mocks = vi.hoisted(() => ({ channel: vi.fn(), requireNumber: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/whatsapp/numbers/directory', () => ({ channelOfNumber: mocks.channel }))
vi.mock('@/features/whatsapp/numbers/credentials', () => ({ WHATSAPP_NUMBER_REQUIRED: 'WHATSAPP_NUMBER_REQUIRED', requireCompanyNumber: mocks.requireNumber }))

import { assertCampaignNumber } from '@/features/campaigns/services/campaign-service'

const ID = new Types.ObjectId()

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireNumber.mockResolvedValue({ id: String(ID), ativo: true })
})

describe('número de envio da campanha', () => {
  it('instância de WhatsApp Web → 422 CAMPAIGN_REQUIRES_META_NUMBER, sem resolver como número da Meta', async () => {
    mocks.channel.mockResolvedValue('web')
    await expect(assertCampaignNumber(companyCtx(['admin']), { whatsappNumberId: ID })).rejects.toMatchObject({
      status: 422,
      code: 'CAMPAIGN_REQUIRES_META_NUMBER',
      message: 'Campanhas só podem ser enviadas por um número da Meta API.',
    })
    expect(mocks.requireNumber).not.toHaveBeenCalled()
  })

  it('número da Meta segue a regra de antes', async () => {
    mocks.channel.mockResolvedValue('meta')
    await expect(assertCampaignNumber(companyCtx(['admin']), { whatsappNumberId: ID })).resolves.toBe(String(ID))
    expect(mocks.requireNumber).toHaveBeenCalledWith(expect.any(String), String(ID))
  })
})
