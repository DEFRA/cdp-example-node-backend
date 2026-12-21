import { randomBytes, randomUUID } from 'node:crypto'

/**
 * In-memory stand-in for the CDP Cognito credentials API client, for running
 * the service locally (or in tests) without access to the CDP platform API.
 *
 * It has the same interface as `createCdpCognitoClient` and mimics the API's
 * behaviour closely enough to exercise the user management flow:
 * - write operations are keyed on client name, getClient on client id
 * - createClients skips names that already exist
 * - secrets are only returned by create and rotate
 * - rotate keeps the previous secret; purge keeps only the newest
 *
 * State lives in memory and is lost on restart. Never use this in a deployed
 * environment: the secrets it issues are not real Cognito credentials.
 *
 * @param {{ pageSize?: number }} [options] - default page size for listClientPages
 * @return {ReturnType<typeof import('./cdp-cognito-client.js').createCdpCognitoClient>}
 */
export function createMockCdpCognitoClient({
  pageSize: defaultPageSize = 60
} = {}) {
  /** @type {Map<string, object>} keyed on client name */
  const clients = new Map()
  let lastSecretTime = 0

  // Secret ids are `<client_id>--<epoch_ms>`, so keep them unique and
  // increasing even when several are issued in the same millisecond.
  function newSecret(clientId) {
    lastSecretTime = Math.max(Date.now(), lastSecretTime + 1)
    return {
      id: `${clientId}--${lastSecretTime}`,
      created_at: new Date(lastSecretTime).toISOString(),
      value: randomBytes(32).toString('base64url')
    }
  }

  const secretIds = (client) =>
    client.secrets.map((s) => ({ id: s.id, created_at: s.created_at }))

  const summary = (client) => ({
    client_name: client.client_name,
    client_id: client.client_id,
    client_secrets: secretIds(client)
  })

  const existing = (clientNames) =>
    [...new Set(clientNames)].map((n) => clients.get(n)).filter(Boolean)

  async function* listClientPages({ pageSize = defaultPageSize } = {}) {
    const all = [...clients.values()].map(summary)
    for (let i = 0; i < all.length; i += pageSize) {
      yield all.slice(i, i + pageSize)
    }
  }

  return {
    listClientPages,

    async listClients(options) {
      const result = []
      for await (const page of listClientPages(options)) {
        result.push(...page)
      }
      return result
    },

    async getClient(clientId) {
      const client = [...clients.values()].find((c) => c.client_id === clientId)
      if (!client) return null

      const details = structuredClone(client)
      delete details.secrets
      return { ...details, client_secrets: secretIds(client) }
    },

    async createClients(clientNames) {
      const created = []
      for (const name of new Set(clientNames)) {
        if (clients.has(name)) continue

        const clientId = randomUUID().replaceAll('-', '').slice(0, 26)
        const now = new Date().toISOString()
        const secret = newSecret(clientId)
        clients.set(name, {
          client_name: name,
          client_id: clientId,
          created_at: now,
          last_modified_at: now,
          allowed_oauth_flows: ['client_credentials'],
          allowed_oauth_scopes: ['resource-server/access'],
          allowed_oauth_flows_user_pool_client: true,
          explicit_auth_flows: ['ALLOW_REFRESH_TOKEN_AUTH'],
          access_token_validity: null,
          id_token_validity: null,
          refresh_token_validity: 30,
          token_validity_units: {},
          secrets: [secret]
        })
        created.push({
          client_id: clientId,
          client_name: name,
          client_secret: secret.value
        })
      }
      return created
    },

    async rotateClientCredentials(clientNames) {
      return existing(clientNames).map((client) => {
        const secret = newSecret(client.client_id)
        client.secrets.push(secret)
        client.last_modified_at = new Date().toISOString()
        return {
          client_id: client.client_id,
          client_name: client.client_name,
          client_secret: secret.value
        }
      })
    },

    async purgeOldClientCredentials(clientNames, { createdBefore } = {}) {
      const cutoff = createdBefore ? new Date(createdBefore) : null
      return existing(clientNames).map((client) => {
        const newest = client.secrets.at(-1)
        client.secrets = client.secrets.filter(
          (s) => s === newest || (cutoff && new Date(s.created_at) >= cutoff)
        )
        client.last_modified_at = new Date().toISOString()
        return summary(client)
      })
    },

    async deleteClients(clientNames) {
      for (const name of clientNames) clients.delete(name)
    }
  }
}
