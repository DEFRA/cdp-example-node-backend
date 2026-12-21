import { SignatureV4 } from '@smithy/signature-v4'
import { HttpRequest } from '@smithy/protocol-http'
import { Sha256 } from '@aws-crypto/sha256-js'

import { CdpApiError, createCdpCognitoClient } from './cdp-cognito-client.js'

/* global fetchMock -- installed by .vite/setup-files.js */

const credentials = {
  accessKeyId: 'AKIDEXAMPLE',
  secretAccessKey: 'AAAAAAAAAAAAA/AAAAAAA+AAAAAAAAEXAMPLEKEY',
  sessionToken: 'session-token'
}

const poolBase =
  'https://cdp-api.example.test/tenants/services/my-example-service/user-pool'

function jsonResponse(body, { status = 200, requestId = 'req-123' } = {}) {
  return {
    status,
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json',
      'x-amzn-RequestId': requestId
    }
  }
}

function lastCall(index = 0) {
  const [url, init] = fetchMock.mock.calls[index]
  return { url: new URL(url), init }
}

/**
 * Re-signs the request exactly as it was sent to fetch, and checks the
 * resulting signature matches the one sent. This is what API Gateway does.
 */
async function expectValidSignature({ url, init }) {
  const { authorization, ...headers } = init.headers
  const signer = new SignatureV4({
    credentials,
    region: 'eu-west-2',
    service: 'execute-api',
    sha256: Sha256
  })
  const amzDate = headers['x-amz-date']
  const signingDate = new Date(
    amzDate.replace(
      /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,
      '$1-$2-$3T$4:$5:$6Z'
    )
  )
  const resigned = await signer.sign(
    new HttpRequest({
      method: init.method,
      protocol: url.protocol,
      hostname: url.hostname,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      headers,
      body: init.body
    }),
    { signingDate }
  )
  expect(resigned.headers.authorization).toBe(authorization)
}

describe('#createCdpCognitoClient', () => {
  let client

  beforeEach(() => {
    fetchMock.resetMocks()
    client = createCdpCognitoClient({
      baseUrl: 'https://cdp-api.example.test',
      serviceName: 'my-example-service',
      credentials
    })
  })

  test('Should require baseUrl and serviceName', () => {
    expect(() => createCdpCognitoClient({ serviceName: 'x' })).toThrow(
      /baseUrl/
    )
    expect(() => createCdpCognitoClient({ baseUrl: 'x' })).toThrow(
      /serviceName/
    )
  })

  test('Should keep an explicit scheme and port in baseUrl', async () => {
    client = createCdpCognitoClient({
      baseUrl: 'http://localhost:3939',
      serviceName: 'my-example-service',
      credentials
    })
    fetchMock.mockResponseOnce(jsonResponse({ client_details: [] }))

    await client.listClients()

    const { url, init } = lastCall()
    expect(url.origin).toBe('http://localhost:3939')
    expect(init.headers.host).toBe('localhost:3939')
  })

  describe('listClients', () => {
    test('Should follow next_token until exhausted and sign every page', async () => {
      fetchMock
        .mockResponseOnce(
          jsonResponse({
            client_details: [{ client_name: 'a' }],
            next_token: 'N2Vxc3A3+YXZq/MzZuMGhoZDJqd9UwdDc5MjE='
          })
        )
        .mockResponseOnce(
          jsonResponse({
            client_details: [{ client_name: 'b' }],
            next_token: null
          })
        )

      const clients = await client.listClients({ pageSize: 30 })

      expect(clients).toEqual([{ client_name: 'a' }, { client_name: 'b' }])
      expect(fetchMock).toHaveBeenCalledTimes(2)

      const first = lastCall(0)
      expect(first.url.href).toBe(`${poolBase}/fetch-details?page_size=30`)
      await expectValidSignature(first)

      const second = lastCall(1)
      expect(second.url.searchParams.get('next_token')).toBe(
        'N2Vxc3A3+YXZq/MzZuMGhoZDJqd9UwdDc5MjE='
      )
      expect(second.url.searchParams.get('page_size')).toBe('30')
      await expectValidSignature(second)
    })

    test('Should yield pages from listClientPages', async () => {
      fetchMock
        .mockResponseOnce(
          jsonResponse({ client_details: [1], next_token: 't' })
        )
        .mockResponseOnce(jsonResponse({ client_details: [2] }))

      const pages = []
      for await (const page of client.listClientPages()) pages.push(page)

      expect(pages).toEqual([[1], [2]])
    })
  })

  describe('getClient', () => {
    test('Should return the client details object', async () => {
      const details = { client_id: 'abc', client_secrets: [] }
      fetchMock.mockResponseOnce(jsonResponse({ client_details: details }))

      await expect(client.getClient('abc')).resolves.toEqual(details)
      const call = lastCall()
      expect(call.url.href).toBe(`${poolBase}/clients/abc/fetch-details`)
      await expectValidSignature(call)
    })

    test('Should encode the client id', async () => {
      fetchMock.mockResponseOnce(jsonResponse({ client_details: {} }))

      await client.getClient('a/b')

      expect(lastCall().url.pathname).toMatch(
        /\/clients\/a%2Fb\/fetch-details$/
      )
    })

    test('Should return null on 404', async () => {
      fetchMock.mockResponseOnce(
        jsonResponse({ message: 'not found' }, { status: 404 })
      )

      await expect(client.getClient('missing')).resolves.toBeNull()
    })
  })

  describe('write operations', () => {
    test('Should POST signed JSON to create-clients and return client_details', async () => {
      const created = [
        { client_name: 'port-bristol', client_id: 'id', client_secret: 's' }
      ]
      fetchMock.mockResponseOnce(jsonResponse({ client_details: created }))

      await expect(client.createClients(['port-bristol'])).resolves.toEqual(
        created
      )

      const call = lastCall()
      expect(call.url.href).toBe(`${poolBase}/create-clients`)
      expect(call.init.method).toBe('POST')
      expect(call.init.headers['content-type']).toBe('application/json')
      expect(JSON.parse(call.init.body)).toEqual({
        client_names: ['port-bristol']
      })
      await expectValidSignature(call)
    })

    test('Should send only client_names to rotate-client-credentials', async () => {
      fetchMock.mockResponseOnce(jsonResponse({ client_details: [] }))

      await client.rotateClientCredentials(['port-bristol'])

      const call = lastCall()
      expect(call.url.href).toBe(`${poolBase}/rotate-client-credentials`)
      expect(JSON.parse(call.init.body)).toEqual({
        client_names: ['port-bristol']
      })
    })

    test('Should send an ISO creation_cutoff to purge-old-client-credentials', async () => {
      fetchMock.mockResponseOnce(jsonResponse({ client_details: [] }))

      await client.purgeOldClientCredentials(['port-bristol'], {
        createdBefore: new Date('2026-06-26T12:20:00Z')
      })

      const call = lastCall()
      expect(call.url.href).toBe(`${poolBase}/purge-old-client-credentials`)
      expect(JSON.parse(call.init.body)).toEqual({
        client_names: ['port-bristol'],
        creation_cutoff: '2026-06-26T12:20:00.000Z'
      })
    })

    test('Should omit creation_cutoff when not given', async () => {
      fetchMock.mockResponseOnce(jsonResponse({ client_details: [] }))

      await client.purgeOldClientCredentials(['port-bristol'])

      expect(JSON.parse(lastCall().init.body)).toEqual({
        client_names: ['port-bristol']
      })
    })

    test('Should resolve to undefined from delete-clients', async () => {
      fetchMock.mockResponseOnce(jsonResponse({ client_details: [] }))

      await expect(
        client.deleteClients(['port-bristol'])
      ).resolves.toBeUndefined()
      expect(lastCall().url.href).toBe(`${poolBase}/delete-clients`)
    })
  })

  test('Should throw CdpApiError with status, request id and body', async () => {
    fetchMock.mockResponseOnce(
      jsonResponse(
        { message: 'Forbidden' },
        { status: 403, requestId: 'abc-1' }
      )
    )

    const error = await client.createClients(['x']).catch((e) => e)

    expect(error).toBeInstanceOf(CdpApiError)
    expect(error.status).toBe(403)
    expect(error.requestId).toBe('abc-1')
    expect(error.body).toEqual({ message: 'Forbidden' })
    expect(error.message).toContain('abc-1')
  })

  test('Should cope with a non-JSON error body', async () => {
    fetchMock.mockResponseOnce({ status: 500, body: 'oops' })

    const error = await client.listClients().catch((e) => e)

    expect(error).toBeInstanceOf(CdpApiError)
    expect(error.status).toBe(500)
    expect(error.body).toBeNull()
  })
})
