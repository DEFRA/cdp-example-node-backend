import Hapi from '@hapi/hapi'

import { basicAuth } from '#/plugins/basic-auth.js'
import { basic } from '#/routes/auth/basic.js'

const username = 'cdp-example-node-frontend'
const password = 'test-password'

const createTestServer = async (options) => {
  const server = Hapi.server()
  server.decorate('server', 'logger', { warn: vi.fn() })
  await server.register({ plugin: basicAuth, options })
  server.route(basic)
  return server
}

const callEndpoint = (server, credentials) =>
  server.inject({
    method: 'GET',
    url: '/auth/basic',
    headers: credentials
      ? {
          authorization: `Basic ${Buffer.from(credentials).toString('base64')}`
        }
      : {}
  })

describe('#basicAuth', () => {
  let server

  beforeAll(async () => {
    server = await createTestServer({ username, password })
  })

  test('Should accept the shared username and password', async () => {
    const { statusCode, result } = await callEndpoint(
      server,
      `${username}:${password}`
    )

    expect(statusCode).toBe(200)
    expect(result).toEqual({ message: 'success', caller: username })
  })

  test.each([
    ['no credentials', undefined],
    ['a wrong password', `${username}:wrong`],
    ['an empty password', `${username}:`],
    ['a wrong username', `another-service:${password}`]
  ])('Should reject %s', async (_description, credentials) => {
    expect((await callEndpoint(server, credentials)).statusCode).toBe(401)
  })

  test('Should reject every call when no password is configured', async () => {
    const unconfigured = await createTestServer({ username, password: null })

    expect((await callEndpoint(unconfigured, `${username}:`)).statusCode).toBe(
      401
    )
    expect(
      (await callEndpoint(unconfigured, `${username}:null`)).statusCode
    ).toBe(401)
  })
})
