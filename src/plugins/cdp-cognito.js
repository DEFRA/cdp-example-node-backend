import { createCdpCognitoClient } from '#/services/cognito-user-management/client/cdp-cognito-client.js'
import { createMockCdpCognitoClient } from '#/services/cognito-user-management/client/mock-cdp-cognito-client.js'

/**
 * Makes a CDP Cognito credentials API client available as
 * `server.cdpCognitoClient` and `request.cdpCognitoClient`.
 *
 * With `mock` set (CDP_COGNITO_MOCK=true) an in-memory mock client is used
 * instead, so the user management routes can be exercised locally.
 *
 * Otherwise the client is null when CDP_BASE_API_URL isn't set (e.g. local
 * development), so routes that need it should check for that.
 */
export const cdpCognito = {
  plugin: {
    name: 'cdp-cognito',
    version: '1.0.0',
    register(server, { baseUrl, serviceName, mock = false }) {
      let client = null

      if (mock) {
        server.logger.warn(
          'CDP_COGNITO_MOCK is set: using an in-memory mock of the Cognito credentials API'
        )
        client = createMockCdpCognitoClient()
      } else if (baseUrl) {
        client = createCdpCognitoClient({ baseUrl, serviceName })
      } else {
        server.logger.warn(
          'CDP_BASE_API_URL is not set: Cognito user management is unavailable'
        )
      }

      server.decorate('server', 'cdpCognitoClient', client)
      server.decorate('request', 'cdpCognitoClient', () => client, {
        apply: true
      })
    }
  }
}
