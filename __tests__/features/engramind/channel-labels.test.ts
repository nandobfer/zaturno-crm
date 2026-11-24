import { describe, expect, it } from 'vitest'
import { channelDisplayHint, channelDisplayName, channelNameParts } from '@engramind/client/react'
import { agentChannelLabels, labelsFromRecord, UNNAMED_COMPANY, UNNAMED_CONTACT, UNNAMED_PERSON } from '@/features/engramind/display/channel-labels'
import { ASSISTANT_GLOBAL_CHANNEL, GLOBAL_CHANNEL, assistantCompanyChannel, assistantUserChannel, companyChannel, contactChannel } from '@/features/engramind/constants'
import { SALES_AGENT_NAME } from '@/features/sales-agent/constants'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const CONTACT = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const USER = '0123456789abcdef01234567'
const OBJECT_ID = /[a-f0-9]{24}/

const named = agentChannelLabels({
  assistantName: 'Zé',
  salesGlobal: true,
  companies: [{ id: COMPANY, nome: 'Acme' }],
  contacts: [{ id: CONTACT, companyId: COMPANY, nome: 'Helena' }],
  assistantGlobal: true,
  assistantCompanies: [{ id: COMPANY, nome: 'Acme' }],
  assistantUsers: [{ id: USER, nome: 'Maria' }],
})

const unnamed = agentChannelLabels({
  companies: [{ id: COMPANY, nome: null }],
  contacts: [{ id: CONTACT, companyId: COMPANY, nome: '  ' }],
  assistantCompanies: [{ id: COMPANY }],
  assistantUsers: [{ id: USER, nome: '' }],
})

const ALL = [GLOBAL_CHANNEL, companyChannel(COMPANY), contactChannel(COMPANY, CONTACT), ASSISTANT_GLOBAL_CHANNEL, assistantCompanyChannel(COMPANY), assistantUserChannel(USER)]

describe('rótulos dos canais sem ids (ZC-36)', () => {
  it('global, empresa, contato e os três do assistente com o nome legível', () => {
    expect(channelDisplayName(GLOBAL_CHANNEL, named)).toBe(`${SALES_AGENT_NAME} · Global`)
    expect(channelDisplayName(companyChannel(COMPANY), named)).toBe('Empresa · Acme')
    expect(channelDisplayName(contactChannel(COMPANY, CONTACT), named)).toBe('Contato · Helena')
    expect(channelDisplayName(ASSISTANT_GLOBAL_CHANNEL, named)).toBe('Zé · Global')
    expect(channelDisplayName(assistantCompanyChannel(COMPANY), named)).toBe('Zé · Empresa · Acme')
    expect(channelDisplayName(assistantUserChannel(USER), named)).toBe('Zé · Pessoa · Maria')
  })

  it('nenhum nome, prefixo, título ou dica traz ObjectId (com e sem nome no banco)', () => {
    for (const labels of [named, unnamed]) {
      for (const slug of ALL) {
        if (!labels.has(slug)) continue
        const parts = channelNameParts(slug, labels, { hideSlug: true })
        for (const text of [parts.prefix, parts.title, parts.hint ?? '', channelDisplayName(slug, labels, { hideSlug: true }), channelDisplayHint(slug, labels, { hideSlug: true })]) expect(text).not.toMatch(OBJECT_ID)
      }
    }
  })

  it('sem nome no banco: rótulo textual, nunca o id', () => {
    expect(channelDisplayName(companyChannel(COMPANY), unnamed)).toBe(`Empresa · ${UNNAMED_COMPANY}`)
    expect(channelDisplayName(contactChannel(COMPANY, CONTACT), unnamed)).toBe(`Contato · ${UNNAMED_CONTACT}`)
    expect(channelDisplayName(assistantUserChannel(USER), unnamed)).toContain(UNNAMED_PERSON)
  })

  it('canal fora do mapa com hideSlug: nome textual, sem o slug', () => {
    const other = contactChannel(COMPANY, 'd2d2d2d2d2d2d2d2d2d2d2d2')
    expect(channelDisplayName(other, named, { hideSlug: true })).not.toMatch(OBJECT_ID)
    expect(channelDisplayHint(other, named, { hideSlug: true })).not.toMatch(OBJECT_ID)
  })

  it('o mapa atravessa a rede (registro → Map) sem perder nada', () => {
    expect(labelsFromRecord(Object.fromEntries(named))).toEqual(named)
    expect(labelsFromRecord(null).size).toBe(0)
  })
})
