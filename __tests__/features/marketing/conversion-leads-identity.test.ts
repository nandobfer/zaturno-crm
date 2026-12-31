import { Types } from 'mongoose'
import { describe, it, vi, expect, beforeEach } from 'vitest'
import type { ILead } from '@/lib/db/models/Lead'
import type { DeliveryContext, DeliveryEvaluation } from '@/features/marketing/conversions/services/delivery-request'
import { resolveIdentity } from '@/features/marketing/conversions/destinations/meta-conversion-leads/identity-resolver'
import { submissionKey } from '@/features/marketing/meta-lead-ads/utils/identity'
const mocks = vi.hoisted(() => ({ receipt: vi.fn(), other: vi.fn(), interaction: vi.fn(), evidence: vi.fn(), form: vi.fn(), page: vi.fn() }))
vi.mock('@/lib/db/models/MarketingMetaReceipt', () => ({ MarketingMetaReceipt: { findOne: mocks.receipt, exists: () => ({ session: mocks.other }) } }))
vi.mock('@/lib/db/models/MarketingInteraction', () => ({ MarketingInteraction: { findOne: mocks.interaction } }))
vi.mock('@/lib/db/models/MarketingEvidence', () => ({ MarketingEvidence: { findOne: mocks.evidence } }))
vi.mock('@/lib/db/models/MarketingMetaForm', () => ({ MarketingMetaForm: { findOne: mocks.form } }))
vi.mock('@/lib/db/models/MarketingMetaPage', () => ({ MarketingMetaPage: { exists: () => ({ session: mocks.page }) } }))
vi.mock('@/lib/crypto/secretBox', () => ({ deriveSubkey: () => Buffer.alloc(32), decryptSecret: (box: string) => box }))
vi.mock('@/features/marketing/services/journey-query', () => ({ visibleInteractions: () => [{ vigente: true }] }))
vi.mock('@/features/marketing/services/policy-service', () => ({ RETENTION_TARGETS: { retencaoEvidencias: { paths: {} } } }))
vi.mock('@/features/marketing/utils/expiration', () => ({ activeConditions: () => [{ vigente: true }] }))
const oid = () => new Types.ObjectId(),
  companyId = oid(),
  contactId = oid(),
  consentId = oid(),
  receiptId = oid(),
  form = oid(),
  absorbed = oid()
const lead = { _id: oid(), companyId, leadsAbsorvidos: [absorbed] } as ILead
const at = new Date(1730000000000),
  generated = new Date(+at - 2000)
const identity = { leadgenId: '98765432109876543', pageId: '12345', formId: '56789', geradaEm: generated.toISOString() }
const receipt = {
  ...identity,
  submetidaEm: generated,
  resolvidaEm: at,
  estado: 'vinculado',
  criado: true,
  chave: submissionKey({ ...identity, companyId: String(companyId) }),
}
const context = { now: at } as DeliveryContext
const query = (doc: unknown) => ({ lean: async () => doc })
const resolve = (initial = false, production = true, key?: string) =>
  resolveIdentity(
    lead,
    receiptId,
    [String(form)],
    at,
    initial,
    production,
    { signals: { contactId, interacao: key ? { chave: key } : null }, autorizacoes: [{ _id: consentId, finalidade: 'atribuicao' }] } as unknown as DeliveryEvaluation,
    context,
  )
beforeEach(() => {
  vi.clearAllMocks()
  mocks.receipt.mockReturnValue(query(receipt))
  mocks.other.mockResolvedValue(false)
  mocks.page.mockResolvedValue(true)
  mocks.form.mockReturnValue(query({ _id: form }))
  mocks.interaction.mockReturnValue(query({ _id: oid(), natureza: 'aquisicao', consentId }))
  mocks.evidence.mockReturnValue(query({ dados: JSON.stringify(identity) }))
})
describe('Identidade nativa', () => {
  it('reconhece a aquisição após mescla e exige correspondência em todas as consultas', async () => {
    mocks.receipt.mockReturnValue(query({ ...receipt, leadId: absorbed }))
    mocks.interaction.mockReturnValue(query({ _id: oid(), natureza: 'posterior', leadId: lead._id, consentId }))
    expect(await resolve()).toMatchObject({ leadgenId: identity.leadgenId })
    for (const fn of [mocks.form, mocks.interaction, mocks.receipt, mocks.evidence]) expect(fn.mock.calls[0]![0]).toMatchObject({ companyId })
    expect(mocks.receipt.mock.calls[0]![0]).toMatchObject({ contactId, leadId: { $in: [lead._id, absorbed] } })
    expect(mocks.interaction.mock.calls[0]![0]).toMatchObject({ canal: 'formulario_meta', chave: `meta-lead:${receiptId}`, contactId, $and: [{ vigente: true }] })
    expect(mocks.evidence.mock.calls[0]![0]).toMatchObject({ consentId, contactId, $and: [{ vigente: true }] })
  })
  it('aceita o vínculo posterior somente como entrada própria', async () => {
    mocks.receipt.mockReturnValue(query({ ...receipt, criado: false }))
    mocks.interaction.mockReturnValue(query({ _id: oid(), natureza: 'posterior', consentId }))
    expect(await resolve(true)).toMatchObject({ leadgenId: identity.leadgenId })
    expect(await resolve()).toEqual({ reason: 'formulario_ausente' })
  })
  it.each(['web:1', 'whatsapp:2'])('não atribui a aquisição %s ao formulário', async (key) =>
    expect(await resolve(false, true, key)).toEqual({ reason: 'formulario_ausente' }),
  )
  it('não escolhe uma submissão dentre várias', async () => {
    mocks.receipt.mockReturnValue(query({ ...receipt, leadId: absorbed }))
    mocks.interaction.mockReturnValue(query({ _id: oid(), natureza: 'posterior', leadId: lead._id, consentId }))
    mocks.other.mockResolvedValue(true)
    expect(await resolve()).toEqual({ reason: 'formulario_ambiguo' })
    expect(mocks.evidence).not.toHaveBeenCalled()
  })
  it('aguarda a E09', async () => {
    mocks.receipt.mockReturnValue(query({ ...receipt, origemPendente: true }))
    expect(await resolve()).toEqual({ reason: 'estagio_anterior' })
  })
  it('isola o lead de teste', async () => {
    mocks.receipt.mockReturnValue(query({ ...receipt, testeExterno: true }))
    expect(await resolve()).toEqual({ reason: 'formulario_teste' })
    expect(await resolve(true, false)).toMatchObject({ leadgenId: identity.leadgenId })
  })
  it.each([{ formId: '999' }, { pageId: '1' }, { leadgenId: '98765432109876542' }, { leadgenId: 123 }])('recusa evidência divergente %j', async (change) => {
    mocks.evidence.mockReturnValue(query({ dados: JSON.stringify({ ...identity, ...change }) }))
    expect(await resolve()).toEqual({ reason: 'formulario_invalido' })
  })
  it('recusa datas divergentes e evidência eliminada', async () => {
    mocks.evidence.mockReturnValue(query({ dados: JSON.stringify({ ...identity, geradaEm: at }) }))
    expect(await resolve()).toEqual({ reason: 'formulario_data' })
    mocks.evidence.mockReturnValue(query(null))
    expect(await resolve()).toEqual({ reason: 'formulario_ausente' })
  })
  it('impede página desconectada e autorização divergente', async () => {
    mocks.page.mockResolvedValueOnce(false)
    expect(await resolve()).toEqual({ reason: 'formulario_configuracao' })
    mocks.interaction.mockReturnValue(query({ natureza: 'aquisicao', consentId: oid() }))
    expect(await resolve()).toEqual({ reason: 'formulario_ausente' })
  })
})
