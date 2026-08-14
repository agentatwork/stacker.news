/* eslint-env jest */

import { parsePaymentRequest } from 'ln-service'
import { BOLT11_NETWORK_BY_CHAIN_ID, bolt11NetworkForChainIds } from '../bolt11-network.js'

// Chain ids as `getWalletInfo` reports them: the genesis block hash in internal
// byte order. Spelled out here rather than imported so a typo in the table the
// code uses cannot also silently pass the test.
const MAINNET = '6fe28c0ab6f1b372c1a6a246ae63f74f931e8365e15a089c68d6190000000000'
const TESTNET3 = '43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000'
const TESTNET4 = '43f08bdab050e35b567c864b91f47f50ae725ae2de53bcfbbaf284da00000000'
const SIGNET = 'f61eee3b63a380a477a063af32b2bbc97c9ff9f01f2c4225e973988108000000'
const REGTEST = '06226e46111a0b59caaf126043eb5bbf28c34f3a5e332a1fc7b2b73cf188910f'

describe('bolt11NetworkForChainIds', () => {
  test('maps each chain id lnd can report', () => {
    expect(bolt11NetworkForChainIds([MAINNET])).toBe('bitcoin')
    expect(bolt11NetworkForChainIds([TESTNET3])).toBe('testnet')
    expect(bolt11NetworkForChainIds([SIGNET])).toBe('signet')
    expect(bolt11NetworkForChainIds([REGTEST])).toBe('regtest')
  })

  test('maps testnet4 onto testnet, which is all bolt11 can express', () => {
    expect(bolt11NetworkForChainIds([TESTNET4])).toBe('testnet')
  })

  test('takes the first chain it recognizes', () => {
    expect(bolt11NetworkForChainIds(['deadbeef', REGTEST])).toBe('regtest')
  })

  test('is case insensitive', () => {
    expect(bolt11NetworkForChainIds([MAINNET.toUpperCase()])).toBe('bitcoin')
  })

  test('returns null rather than guessing', () => {
    expect(bolt11NetworkForChainIds(['deadbeef'])).toBeNull()
    expect(bolt11NetworkForChainIds([])).toBeNull()
    expect(bolt11NetworkForChainIds(undefined)).toBeNull()
    expect(bolt11NetworkForChainIds([null, 42, {}])).toBeNull()
  })

  test('table is not mutable at runtime', () => {
    expect(Object.isFrozen(BOLT11_NETWORK_BY_CHAIN_ID)).toBe(true)
  })
})

// Why the comparison decodes the invoice instead of matching its prefix. Both
// of these are real signed invoices over the same payment hash, differing only
// in network.
describe('bolt11 prefixes overlap', () => {
  const REGTEST_INVOICE = 'lnbcrt10n1pj48ugqpp5l27r6hvrswzjke9klmgkmhsl7wykx7q3w99xueykh37arrtlqruq9qzsqxqrrssdp8wdhzqmn9w3mk7untyp3ksetrdvsxv6tcw36hyegsp5qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqsnp4q0n2mgu5d3g9xks8a4ferz5skeg4lr55yrl2uczy3jfv5ufh2x0kkpnppekqhms2qp92j7n5f7f6nf2fxmyk9way4ycynhvyaael7j0z4fcfh37p3cjlk98wzlyq0sxghu06298t8u7grctsw76usr3q5xrspdzmgs2'
  const MAINNET_INVOICE = 'lnbc10n1pj48ugqpp5l27r6hvrswzjke9klmgkmhsl7wykx7q3w99xueykh37arrtlqruq9qzsqxqrrssdp8wdhzqmn9w3mk7untyp3ksetrdvsxv6tcw36hyegsp5qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqsnp4q0n2mgu5d3g9xks8a4ferz5skeg4lr55yrl2uczy3jfv5ufh2x0kkwev0vhvexhsl3vx3chhp0wx62khynyamrt23683qm28gfy6zm70qcfl7cym37kktsarx5vu2m4r6cah9r3w8kqtmdppeshys2ypzy7qqgxcxge'

  test('a regtest invoice passes a naive mainnet prefix check', () => {
    // the check #1028 proposed as an alternative, and the reason we do not use
    // it: `lnbc` is a prefix of `lnbcrt`, so this is true of both invoices
    expect(REGTEST_INVOICE.startsWith('lnbc')).toBe(true)
    expect(MAINNET_INVOICE.startsWith('lnbc')).toBe(true)
  })

  test('decoding tells them apart', () => {
    expect(parsePaymentRequest({ request: REGTEST_INVOICE }).network).toBe('regtest')
    expect(parsePaymentRequest({ request: MAINNET_INVOICE }).network).toBe('bitcoin')
  })

  test('decoded networks are the names the chain id table returns', () => {
    expect(parsePaymentRequest({ request: MAINNET_INVOICE }).network)
      .toBe(bolt11NetworkForChainIds([MAINNET]))
    expect(parsePaymentRequest({ request: REGTEST_INVOICE }).network)
      .toBe(bolt11NetworkForChainIds([REGTEST]))
  })
})
