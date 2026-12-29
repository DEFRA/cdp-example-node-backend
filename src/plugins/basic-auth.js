import { createHash, timingSafeEqual } from 'node:crypto'

import hapiBasic from '@hapi/basic'

const sha256 = (value) => createHash('sha256').update(value).digest()

const isEqual = (actual, expected) =>
  timingSafeEqual(sha256(actual), sha256(expected))

/**
 * Adds the `basic` auth strategy: only accepts calls carrying the username and password shared with the calling
 * service. Rejects every call when no password is configured.
 */
export const basicAuth = {
  plugin: {
    name: 'basic-auth',
    async register(server, { username, password }) {
      if (!password) {
        server.logger.warn(
          'SERVICE_AUTH_PASSWORD is not set: calls using basic auth will be rejected'
        )
      }

      await server.register(hapiBasic)
      server.auth.strategy('basic', 'basic', {
        validate: (_request, actualUsername, actualPassword) => ({
          isValid:
            Boolean(password) &&
            isEqual(actualUsername, username) &&
            isEqual(actualPassword, password),
          credentials: { username: actualUsername }
        })
      })
    }
  }
}
