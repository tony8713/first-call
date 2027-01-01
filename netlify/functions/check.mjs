import { preview } from '../../check.mjs'
import offer from '../../offer.json' with { type: 'json' }

export const config = { path: '/api/check' }

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const reply = (body, status = 200) => Response.json(body, { status, headers })
const problem = (detail, status) => reply({ status: 'invalid', detail, spendingAuthorized: false }, status)

export default async function check(request) {
  if (request.method === 'GET') {
    return reply({ service: 'First Call', method: 'POST', contentType: 'application/json',
      fields: ['network', 'limitUsdc', 'quote or paymentRequired'], costUsdc: '0',
      notice: 'Public quotes only. No signing or payment. The live review is a separate service.',
      order: offer.order, intake: Date.now() < Date.parse(offer.requests_close_utc) ? 'check_availability' : 'closed' })
  }
  if (request.method !== 'POST') return problem('Use GET for instructions or POST for a quote.', 405)
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return problem('Use application/json.', 415)
  }
  const limit = 98304
  if (Number(request.headers.get('content-length')) > limit) return problem('Maximum size is 96 KiB.', 413)
  try {
    const reader = request.body?.getReader()
    if (!reader) return problem('Missing request body.', 400)
    const bytes = new Uint8Array(limit)
    let length = 0
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (length + value.length > limit) {
        await reader.cancel()
        return problem('Maximum size is 96 KiB.', 413)
      }
      bytes.set(value, length)
      length += value.length
    }
    const input = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length))
    const result = preview(JSON.parse(input))
    return reply(result, result.status === 'invalid' ? 422 : 200)
  } catch {
    return problem('Expected UTF-8 JSON.', 400)
  }
}
