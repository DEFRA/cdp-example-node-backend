import { createMockCdpCognitoClient } from './mock-cdp-cognito-client.js'

describe('#createMockCdpCognitoClient', () => {
  let client

  beforeEach(() => {
    client = createMockCdpCognitoClient()
  })

  test('creates clients and returns their secrets once', async () => {
    const created = await client.createClients(['alice', 'bob'])

    expect(created).toEqual([
      {
        client_id: expect.any(String),
        client_name: 'alice',
        client_secret: expect.any(String)
      },
      {
        client_id: expect.any(String),
        client_name: 'bob',
        client_secret: expect.any(String)
      }
    ])

    const listed = await client.listClients()
    expect(listed).toHaveLength(2)
    expect(JSON.stringify(listed)).not.toContain(created[0].client_secret)
  })

  test('skips names that already exist', async () => {
    await client.createClients(['alice'])
    expect(await client.createClients(['alice'])).toEqual([])
  })

  test('getClient looks up by client id and returns null when missing', async () => {
    const [{ client_id: clientId }] = await client.createClients(['alice'])

    const details = await client.getClient(clientId)
    expect(details).toMatchObject({
      client_name: 'alice',
      client_id: clientId,
      client_secrets: [
        {
          id: expect.stringMatching(`^${clientId}--\\d+$`),
          created_at: expect.any(String)
        }
      ]
    })
    expect(details).not.toHaveProperty('secrets')

    expect(await client.getClient('nope')).toBeNull()
  })

  test('rotate adds a secret, purge keeps only the newest', async () => {
    const [{ client_id: clientId }] = await client.createClients(['alice'])

    const [rotated] = await client.rotateClientCredentials(['alice', 'ghost'])
    expect(rotated).toMatchObject({ client_id: clientId, client_name: 'alice' })
    expect((await client.getClient(clientId)).client_secrets).toHaveLength(2)

    const [purged] = await client.purgeOldClientCredentials(['alice'])
    expect(purged.client_secrets).toHaveLength(1)
  })

  test('purge with createdBefore keeps secrets created after the cutoff', async () => {
    const [{ client_id: clientId }] = await client.createClients(['alice'])
    await client.rotateClientCredentials(['alice'])
    await client.rotateClientCredentials(['alice'])

    const secrets = (await client.getClient(clientId)).client_secrets
    const [purged] = await client.purgeOldClientCredentials(['alice'], {
      createdBefore: secrets[1].created_at
    })

    expect(purged.client_secrets.map((s) => s.id)).toEqual([
      secrets[1].id,
      secrets[2].id
    ])
  })

  test('deleteClients removes clients', async () => {
    const [{ client_id: clientId }] = await client.createClients(['alice'])
    expect(await client.deleteClients(['alice'])).toBeUndefined()
    expect(await client.getClient(clientId)).toBeNull()
    expect(await client.listClients()).toEqual([])
  })

  test('listClientPages pages results', async () => {
    await client.createClients(['a', 'b', 'c'])
    const pages = []
    for await (const page of client.listClientPages({ pageSize: 2 })) {
      pages.push(page.map((c) => c.client_name))
    }
    expect(pages).toEqual([['a', 'b'], ['c']])
  })
})
