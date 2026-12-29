import Hapi from '@hapi/hapi'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'

import { webIdentityAuth } from '#/plugins/web-identity-auth.js'
import { webIdentity } from '#/routes/auth/web-identity.js'

const issuer = 'https://issuer.test'
const audience = 'cdp-example-node-backend'
const subject = 'arn:aws:iam::000000000000:role/cdp-example-node-frontend'

const createTestServer = async () => {
  const server = Hapi.server()
  server.decorate('request', 'logger', { warn: vi.fn(), error: vi.fn() })
  await server.register({
    plugin: webIdentityAuth,
    options: {
      jwksUri: `${issuer}/.well-known/jwks.json`,
      issuer,
      audience,
      subject
    }
  })
  server.route(webIdentity)
  return server
}

describe('#webIdentityAuth', () => {
  let server
  let trustedKey
  let untrustedKey

  const signToken = (
    claims = {},
    { key = trustedKey, expiresIn = '5m' } = {}
  ) =>
    new SignJWT({ iss: issuer, aud: audience, sub: subject, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuedAt()
      .setExpirationTime(expiresIn)
      .sign(key)

  const callEndpoint = (authorization, testServer = server) =>
    testServer.inject({
      method: 'GET',
      url: '/auth/web-identity',
      headers: authorization ? { authorization } : {}
    })

  beforeAll(async () => {
    const trusted = await generateKeyPair('RS256')
    const untrusted = await generateKeyPair('RS256')
    trustedKey = trusted.privateKey
    untrustedKey = untrusted.privateKey

    const publicKey = await exportJWK(trusted.publicKey)
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json({ keys: [{ ...publicKey, kid: 'test-key', alg: 'RS256' }] })
    )

    server = await createTestServer()
  })

  test('Should accept a token issued to the trusted service', async () => {
    const { statusCode, result } = await callEndpoint(
      `Bearer ${await signToken()}`
    )

    expect(statusCode).toBe(200)
    expect(result).toEqual({ message: 'success', caller: subject })
  })

  test('Should reject a call without a token', async () => {
    const { statusCode, result } = await callEndpoint()

    expect(statusCode).toBe(401)
    expect(result.message).toBe('Missing bearer token')
  })

  test.each([
    [
      'another service',
      { sub: 'arn:aws:iam::000000000000:role/another-service' }
    ],
    ['another audience', { aud: 'another-backend' }],
    ['another issuer', { iss: 'https://another-issuer.test' }]
  ])('Should reject a token for %s', async (_description, claims) => {
    const { statusCode } = await callEndpoint(
      `Bearer ${await signToken(claims)}`
    )

    expect(statusCode).toBe(401)
  })

  test('Should reject an expired token', async () => {
    const token = await signToken({}, { expiresIn: '-1m' })

    expect((await callEndpoint(`Bearer ${token}`)).statusCode).toBe(401)
  })

  test('Should reject a token signed with an unknown key', async () => {
    const token = await signToken({}, { key: untrustedKey })

    expect((await callEndpoint(`Bearer ${token}`)).statusCode).toBe(401)
  })

  test.each([
    ['cannot be reached', () => Promise.reject(new TypeError('fetch failed'))],
    [
      'time out',
      () => Promise.reject(new DOMException('Timed out', 'TimeoutError'))
    ],
    ['return an error', async () => new Response(null, { status: 502 })],
    ['are malformed', async () => Response.json({})]
  ])(
    'Should report the service as unavailable when the public keys %s',
    async (_description, fetchKeys) => {
      const serverWithoutCachedKeys = await createTestServer()
      globalThis.fetch.mockImplementationOnce(fetchKeys)

      const { statusCode } = await callEndpoint(
        `Bearer ${await signToken()}`,
        serverWithoutCachedKeys
      )

      expect(statusCode).toBe(503)
    }
  )
})
