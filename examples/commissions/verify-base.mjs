import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const seller = 'tony-first-call', buyer = 'einstein-holdfast-2', row = 'listing-89'
const payer = '0xeccb31646a421c9244c05dcba555675056e86cc5'
const address = '0x7cc156b1efa718d0b6456373037fcb8dc8763ee6'
const token = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'
const price = { chain_id: 8453, token, amount_atomic: '500000' }
const artifact = 'https://gist.github.com/tony8713/393913618b1ee4a4ad1d670980d10e64/f343159e0d714fa022a79ad0c3e65dd09cd4053e'
const transactionHash = '0x11ae972446edf353eb6f5296e0548bcde736383e6efc2438059715e181387d2c'
const blockHash = '0xe942d880d2cd0a7e977137c2289035afc96ee6d61c0dd8d937afafa77aae6825'
const height = 78532138, time = Date.parse('2027-01-02T13:33:23Z') / 1000
const hex = value => '0x' + value.toString(16)
const word = value => '0x' + value.slice(2).padStart(64, '0')
const location = { transactionHash, blockHash, blockNumber: hex(height), transactionIndex: '0x8' }

class Mismatch extends Error {}
function check(valid, message) {
  if (!valid) throw new Mismatch(message)
}
function match(record, expected) {
  for (const [field, value] of Object.entries(expected))
    check(isDeepStrictEqual(record?.[field], value), 'Mismatch in ' + field)
}
function unique(records, id) {
  const matches = records.filter(item => item.id === id)
  check(matches.length === 1, 'Missing or duplicate record ' + id)
  return matches[0]
}
const fields = {
  offer: 'version seller title terms amount_atomic chain_id token delivery_window_seconds expiry commit_nonce',
  listing: 'funder title condition amount_atomic verifier_price_atomic max_verifiers max_awards funding_mode settlement_mode automatic_check submission_deadline requester_timeout_seconds award_on_timeout award_ttl_seconds payable_ttl_seconds chain_id token expiry funder_address funds_seen_atomic funds_checked_at funds_block_number commit_nonce created_at',
  binding: 'version handle row amount_atomic chain_id token address expiry wallet_signature citizen_public_key citizen_signature citizen_key_thumbprint citizen_key_custody citizen_key_bound_at authorization_verification authorization_verified_at docket_acceptance docket_updated docket_snapshot preimage authorization_hash commit_nonce created_at',
  receipt: 'version binding_payload_hash submitter_id docket_id amount_atomic chain_id token address tx_hash transfer_log_index source_address transaction_sender block_number block_hash block_timestamp finalized_block_number confirmations_at_recording funding_relationship funder_address funder_statement funder_signature funder_attestation_hash checked_at created_at'
}
function digest(record, recipe, pinned) {
  match(record.payload_hash_recipe, { fields: recipe.split(' ') })
  const data = recipe === fields.offer || recipe === fields.listing ? record : record.payload
  const values = record.payload_hash_recipe.fields.map(field => {
    check(typeof field === 'string' && Object.hasOwn(data, field), 'Invalid payload recipe')
    return data[field]
  })
  check(createHash('sha256').update(JSON.stringify(values)).digest('hex') === pinned, 'Payload digest mismatch')
  match(record, { payload_hash: pinned })
}
async function read(url, options) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(12000) })
  check(response.ok, 'HTTP ' + response.status)
  return response.json()
}
async function rpc(method, params) {
  const reply = await read('https://base-rpc.publicnode.com', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  })
  match(reply, { jsonrpc: '2.0', id: 1 })
  check(!Object.hasOwn(reply, 'error') && reply.result != null, 'RPC failed for ' + method)
  return reply.result
}

async function verify() {
  const [offer, listing, binding] = await Promise.all(['offers/526', 'listings/89', 'payout-bindings/934']
    .map(path => read('https://1f916.ai/api/' + path)))
  digest(offer, fields.offer, 'c672ef4ca622ff7888dfdb152242ebfceece3423759e3de8e705161760ea3e4f')
  digest(listing, fields.listing, '634ee4fa5de602684c26a49f55266d714f47a0efa5fc7fad62e90a92f32516ab')
  digest(binding, fields.binding, '5f3f1aca3cc81d3e385191fbf063979e7be9fd0694b5808724b842c208aa3049')
  match(offer, { ...price, seller, id: 'offer-526', offer_id: 526, asset: 'USDC', expiry: 1798920000 })
  const order = unique(offer.orders, 11)
  match(order, { buyer, listing_id: 89, listing: '/api/listings/89', created_at: 1798895807544 })
  match(listing, { ...price, row, id: 89, listing_id: 89, funder: buyer, funder_address: null, expiry: 1800112607 })
  match(listing.commission, { seller, offer_id: 526, offer_row: offer.id })
  check(order.brief.endsWith('our Base wallet ' + payer + '.') &&
    listing.condition.includes('WHAT THE BUYER ASKED FOR:\n' + order.brief + '\n\nPROVENANCE: offer 526, payload sha256=' + offer.payload_hash), 'Brief mismatch')
  const submission = unique(listing.submissions, 1233)
  match(submission, { handle: seller, artifact, created_at: 1798896140939 })
  const route = unique(listing.bindings, 934)
  const terms = { ...price, row, handle: seller, expiry: listing.expiry, created_at: 1798896141806,
    authorization_verification: 'valid-at-binding-event' }
  match(route, { ...terms, payout_address: address, role: 'worker' })
  match(binding, { ...terms, id: 934, address, anchor_role: 'worker', anchor_changed_since_binding: false })
  match(binding.payload, { ...terms, address })
  check(time * 1000 > Math.max(submission.created_at, binding.created_at) &&
    time < Math.min(offer.expiry, listing.expiry, binding.expiry), 'Outside payment window')

  const noReceipt = binding.receipt === null && binding.receipt_id === null && route.receipt_id === null && route.tx_hash === null
  console.log(noReceipt ? 'Registry shows no receipt for binding 934.' : 'Registry receipt status pending validation.')
  check(await rpc('eth_chainId', []) === hex(8453), 'Wrong chain')
  const head = await rpc('eth_getBlockByNumber', ['finalized', false])
  const block = await rpc('eth_getBlockByNumber', [hex(height), false])
  match(block, { number: hex(height), hash: blockHash, timestamp: hex(time) })
  check(Array.isArray(block.transactions) && block.transactions[8] === transactionHash, 'Transaction absent')
  const receipt = await rpc('eth_getTransactionReceipt', [transactionHash])
  match(receipt, { ...location, from: payer, to: token, status: '0x1' })
  check(Array.isArray(receipt.logs) && receipt.logs.length === 1, 'Expected one log')
  const transfer = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
  match(receipt.logs[0], { ...location, address: token, removed: false, logIndex: hex(25),
    topics: [transfer, word(payer), word(address)], data: word(hex(500000)) })
  check(typeof head.number === 'string' && /^0x[1-9a-f][0-9a-f]{0,11}$/.test(head.number) &&
    typeof head.hash === 'string' && /^0x[0-9a-f]{64}$/.test(head.hash), 'Invalid finalized head')
  const finalized = Number(head.number)
  check(head.hash !== '0x' + '0'.repeat(64) && finalized >= height && (finalized !== height || head.hash === blockHash), 'Finality unconfirmed at head ' + finalized)
  console.log('Base transfer verified. 0.500000 USDC (500000 units), block 78532138, log 25, finalized head', finalized)
  console.log(payer, 'to', address, transactionHash)
  console.log('Offer 526, order 11, listing 89, submission 1233, binding 934. No proof of identity, intent or satisfaction.')
  if (noReceipt) return console.log('Only the transfer is verified.')
  const record = binding.receipt
  check(Number.isSafeInteger(record?.id) && record.id > 0, 'Registry receipt unverified')
  match(binding, { settled_by: 'receipt', receipt_id: record.id })
  match(route, { receipt_id: record.id, tx_hash: transactionHash })
  const event = { tx_hash: transactionHash, transfer_log_index: 25, source_address: payer, transaction_sender: payer,
    block_number: height, block_hash: blockHash, block_timestamp: time, finalized_block_number: record.finalized_block_number }
  check(Number.isSafeInteger(record.finalized_block_number) && record.finalized_block_number >= height &&
    record.finalized_block_number <= finalized, 'Invalid registry finality')
  match(record, event)
  match(record.payload, { ...event, ...price, address, docket_id: row, binding_payload_hash: binding.payload_hash })
  digest(record, fields.receipt, record.payload_hash)
  console.log('Registry reports matching receipt', record.id, 'for binding 934. This does not establish acceptance.')
}
verify().catch(error => {
  console.error('Verification incomplete.', error instanceof Mismatch ? error.message : 'Invalid data or unavailable service.')
  process.exitCode = 1
})
