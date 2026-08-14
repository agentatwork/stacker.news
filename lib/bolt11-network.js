// lnd and bolt11 do not name networks the same way. `getWalletInfo` reports the
// chain as a chain id -- the genesis block hash in internal byte order -- while
// bolt11 carries a network in its human-readable prefix, which is what
// `parsePaymentRequest().network` hands back. This joins the two so an attached
// wallet's invoice can be compared against the network our own node is on.
//
// We deliberately never compare bolt11 prefixes as strings: they overlap, since
// `lnbc` is a prefix of `lnbcrt` and `lntb` of `lntbs`. A regtest invoice
// therefore passes a naive `startsWith('lnbc')` test, which is the trap this
// check exists to avoid. Decode, then compare the decoded network.

export const BOLT11_NETWORK_BY_CHAIN_ID = Object.freeze({
  // mainnet
  '6fe28c0ab6f1b372c1a6a246ae63f74f931e8365e15a089c68d6190000000000': 'bitcoin',
  // testnet3
  '43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000': 'testnet',
  // testnet4. bolt11 has no prefix of its own for it -- both testnets invoice
  // as `lntb` -- so it maps onto the same name testnet3 does, and the two are
  // indistinguishable from an invoice alone.
  '43f08bdab050e35b567c864b91f47f50ae725ae2de53bcfbbaf284da00000000': 'testnet',
  // signet
  f61eee3b63a380a477a063af32b2bbc97c9ff9f01f2c4225e973988108000000: 'signet',
  // regtest
  '06226e46111a0b59caaf126043eb5bbf28c34f3a5e332a1fc7b2b73cf188910f': 'regtest'
})

// `getWalletInfo` returns chains as an array because lnd historically reported
// more than one. Take the first we recognize, and return null rather than
// guessing when we recognize none.
export function bolt11NetworkForChainIds (chainIds) {
  if (!Array.isArray(chainIds)) return null

  for (const chainId of chainIds) {
    if (typeof chainId !== 'string') continue
    const network = BOLT11_NETWORK_BY_CHAIN_ID[chainId.toLowerCase()]
    if (network) return network
  }

  return null
}
