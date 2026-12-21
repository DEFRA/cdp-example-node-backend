import { SignatureV4 } from '@smithy/signature-v4'
import { HttpRequest } from '@smithy/protocol-http'
import { Sha256 } from '@aws-crypto/sha256-js'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'

/**
 * A client secret that already exists.
 * Note that the secret itself is not returned in this version, just the id of it.
 *
 * @typedef {Object} ClientSecretId
 * @property {string} id - Unique secret identifier, formatted as `<client_id>--<epoch_ms>`.
 * @property {string} created_at - ISO 8601 timestamp of when the secret was created.
 */

/**
 * A newly created client secret.
 * Contains the actual secret/token.
 *
 * @typedef {Object} ClientSecret
 * @property {string} client_id - Internal cognito id for the client.
 * @property {string} client_name - Name of the client.
 * @property {string} client_secret - Token for the client to use.
 */

/**
 * Units for the token validity values. Any unit that is omitted falls back to
 * the service default (access/id: hours, refresh: days).
 *
 * @typedef {Object} TokenValidityUnits
 * @property {'seconds'|'minutes'|'hours'|'days'} [access_token] - Unit for `access_token_validity`.
 * @property {'seconds'|'minutes'|'hours'|'days'} [id_token] - Unit for `id_token_validity`.
 * @property {'seconds'|'minutes'|'hours'|'days'} [refresh_token] - Unit for `refresh_token_validity`.
 */

/**
 * Response from calling the listClients and similar endpoints.
 *
 * @typedef {Object} ClientDetails
 * @property {string} client_name - Human-readable name of the client.
 * @property {string} client_id - Unique client identifier.
 * @property {ClientSecretId[]} client_secrets - Secrets currently issued for this client.
 */

/**
 * Response from calling the getClient
 *
 * @typedef {Object} ClientFullDetails
 * @property {string} client_name - Human-readable name of the client.
 * @property {string} client_id - Unique client identifier.
 * @property {string} created_at - ISO 8601 timestamp of when the client was created.
 * @property {string} last_modified_at - ISO 8601 timestamp of the last modification.
 * @property {string[]} allowed_oauth_flows - OAuth flows the client may use (e.g. `"client_credentials"`).
 * @property {string[]} allowed_oauth_scopes - OAuth scopes the client may request (e.g. `"resource-server/access"`).
 * @property {boolean} allowed_oauth_flows_user_pool_client - Whether the client may use OAuth flows with the user pool.
 * @property {string[]} explicit_auth_flows - Auth flows enabled for the client (e.g. `"ALLOW_REFRESH_TOKEN_AUTH"`, `"ALLOW_USER_SRP_AUTH"`).
 * @property {number|null} access_token_validity - Access token lifetime, in `token_validity_units.access_token`; `null` uses the default.
 * @property {number|null} id_token_validity - ID token lifetime, in `token_validity_units.id_token`; `null` uses the default.
 * @property {number} refresh_token_validity - Refresh token lifetime, in `token_validity_units.refresh_token` (days by default).
 * @property {TokenValidityUnits} token_validity_units - Units for the token validity values; may be empty.
 * @property {ClientSecretId[]} client_secrets - Secrets currently issued for this client. Does not include the secret itself.
 */

/**
 * Reference client for the CDP credentials API, which manages the Cognito
 * user pool clients belonging to a service. See CDP_COGNITO_API.md.
 *
 * Example:
 *   const cognito = createCdpCognitoClient({
 *     baseUrl: config.get('cdpBaseApiUrl'),
 *     serviceName: config.get('serviceName')
 *   })
 *   const [created] = await cognito.createClients(['port-bristol'])
 */
export class CdpApiError extends Error {
  /**
   * @param {number} status
   * @param {string|null} requestId - the x-amzn-RequestId header; quote it when reporting failures
   * @param {unknown} body
   */
  constructor(status, requestId, body) {
    super(
      `CDP credentials API returned ${status} (x-amzn-RequestId: ${requestId})`
    )
    this.name = 'CdpApiError'
    this.status = status
    this.requestId = requestId
    this.body = body
  }
}

/**
 * @param {object} options
 * @param {string} options.baseUrl - CDP_BASE_API_URL. A bare hostname is treated as https.
 * @param {string} options.serviceName - the service that owns the user pool (hard code or set from SERVICE_NAME env var
 * @param {import('@smithy/types').AwsCredentialIdentityProvider} [options.credentials] - defaults to the node credential chain (ECS task role)
 * @param {number} [options.timeoutMs] - the API can take up to 120s to respond
 */
export function createCdpCognitoClient({
  baseUrl,
  serviceName,
  credentials = fromNodeProviderChain(),
  timeoutMs = 120_000
}) {
  if (!baseUrl) throw new Error('baseUrl (CDP_BASE_API_URL) is required')
  if (!serviceName) throw new Error('serviceName is required')

  const base = new URL(baseUrl)

  const signer = new SignatureV4({
    credentials,
    region: 'eu-west-2',
    service: 'execute-api',
    sha256: Sha256
  })
  const poolPath = `/tenants/services/${encodeURIComponent(serviceName)}/user-pool`

  async function call(method, path, { query, body } = {}) {
    const payload = body === undefined ? undefined : JSON.stringify(body)

    const signed = await signer.sign(
      new HttpRequest({
        method,
        protocol: base.protocol,
        hostname: base.hostname,
        port: base.port ? Number(base.port) : undefined,
        path: poolPath + path,
        query,
        headers: {
          host: base.host,
          ...(payload !== undefined && { 'content-type': 'application/json' })
        },
        body: payload
      })
    )

    // Build the URL from the signed request, so what is sent always matches
    // what was signed (path and query are both covered by the signature).
    const url = new URL(signed.path, base)
    for (const [key, value] of Object.entries(signed.query ?? {})) {
      url.searchParams.set(key, value)
    }

    const response = await fetch(url, {
      method: signed.method,
      headers: signed.headers,
      body: signed.body,
      signal: AbortSignal.timeout(timeoutMs)
    })

    const requestId = response.headers.get('x-amzn-requestid')
    const json = await response.json().catch(() => null)

    if (!response.ok) {
      throw new CdpApiError(response.status, requestId, json)
    }

    return json
  }

  const post = async (route, body) =>
    (await call('POST', `/${route}`, { body })).client_details

  /**
   * Yields each page of clients. Lower pageSize (max 60) if you get 429s.
   * @param {{ pageSize?: number }} [options]
   */
  async function* listClientPages({ pageSize } = {}) {
    let nextToken
    do {
      const page = await call('GET', '/fetch-details', {
        query: {
          ...(pageSize && { page_size: String(pageSize) }),
          ...(nextToken && { next_token: nextToken })
        }
      })
      yield page.client_details ?? []
      nextToken = page.next_token
    } while (nextToken)
  }

  return {
    listClientPages,

    /**
     * All clients in the pool, with secret metadata (never secret values).
     * @param {{ pageSize?: number }} [options]
     */
    async listClients(options) {
      const clients = []
      for await (const page of listClientPages(options)) {
        clients.push(...page)
      }
      return clients
    },

    /**
     * One client's configuration and secret metadata, or null if it doesn't exist.
     * @param {string} clientId
     * @return Promise<ClientFullDetails>
     */
    async getClient(clientId) {
      try {
        const response = await call(
          'GET',
          `/clients/${encodeURIComponent(clientId)}/fetch-details`
        )
        return response.client_details
      } catch (error) {
        if (error instanceof CdpApiError && error.status === 404) return null
        throw error
      }
    },

    /**
     * Returns only the newly created clients, each with its client_secret.
     * Names that already exist are skipped. This is the only time the secret
     * is returned: store it immediately and never log the result.
     * @param {string[]} clientNames
     * @return Promise<ClientSecret[]>
     */
    createClients: (clientNames) =>
      post('create-clients', { client_names: clientNames }),

    /**
     * Issues a new secret per client, keeping the previous one valid.
     * Returns the new secrets: store them immediately and never log the result.
     * @param {string[]} clientNames
     * @return {Promise<ClientSecret[]>}
     */
    rotateClientCredentials: (clientNames) =>
      post('rotate-client-credentials', { client_names: clientNames }),

    /**
     * Deletes every secret except the newest, optionally only those created
     * before `createdBefore`.
     * @param {string[]} clientNames
     * @param {{ createdBefore?: Date|string }} [options]
     * @return {Promise<ClientDetails[]>}
     */
    purgeOldClientCredentials: (clientNames, { createdBefore } = {}) =>
      post('purge-old-client-credentials', {
        client_names: clientNames,
        ...(createdBefore && {
          creation_cutoff: new Date(createdBefore).toISOString()
        })
      }),

    /**
     * The API always returns an empty list here, so nothing is returned.
     * Confirm deletion with listClients or getClient.
     * @param {string[]} clientNames
     * @return {Promise<[]>}
     */
    async deleteClients(clientNames) {
      await post('delete-clients', { client_names: clientNames })
    }
  }
}
