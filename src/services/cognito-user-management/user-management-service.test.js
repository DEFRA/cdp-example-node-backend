import { createUser, rotateUserCredentials } from './user-management-service.js'

function mockDeps({ findOne = null, insertOne, updateOne } = {}) {
  const users = {
    findOne: vi.fn().mockResolvedValue(findOne),
    insertOne: insertOne ?? vi.fn().mockResolvedValue({}),
    updateOne: updateOne ?? vi.fn().mockResolvedValue({})
  }
  return {
    users,
    deps: {
      db: { collection: vi.fn().mockReturnValue(users) },
      cdpCognitoClient: {
        createClients: vi
          .fn()
          .mockResolvedValue([
            { client_name: 'port', client_id: 'id', client_secret: 'secret' }
          ]),
        rotateClientCredentials: vi.fn().mockResolvedValue([]),
        deleteClients: vi.fn().mockResolvedValue(undefined)
      },
      logger: { info: vi.fn(), error: vi.fn() }
    }
  }
}

describe('#createUser', () => {
  test('Should remove the Cognito client if the user cannot be saved', async () => {
    const saveError = new Error('duplicate key')
    const { deps } = mockDeps({
      insertOne: vi.fn().mockRejectedValue(saveError)
    })

    await expect(
      createUser(deps, { name: 'port', email: 'a@example.com' })
    ).rejects.toBe(saveError)
    expect(deps.cdpCognitoClient.deleteClients).toHaveBeenCalledWith(['port'])
  })

  test('Should rethrow the save error even if the cleanup fails', async () => {
    const saveError = new Error('duplicate key')
    const { deps } = mockDeps({
      insertOne: vi.fn().mockRejectedValue(saveError)
    })
    deps.cdpCognitoClient.deleteClients.mockRejectedValue(new Error('403'))

    await expect(
      createUser(deps, { name: 'port', email: 'a@example.com' })
    ).rejects.toBe(saveError)
    expect(deps.logger.error).toHaveBeenCalled()
  })

  test('Should never log the client secret', async () => {
    const { deps } = mockDeps()

    await createUser(deps, { name: 'port', email: 'a@example.com' })

    expect(JSON.stringify(deps.logger.info.mock.calls)).not.toContain('secret')
  })
})

describe('#rotateUserCredentials', () => {
  test('Should throw if the user has no Cognito client', async () => {
    const { deps, users } = mockDeps({ findOne: { name: 'port' } })

    await expect(rotateUserCredentials(deps, 'port')).rejects.toThrow(
      /no Cognito client/
    )
    expect(users.updateOne).not.toHaveBeenCalled()
  })
})
