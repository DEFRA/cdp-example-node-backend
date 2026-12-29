import Boom from '@hapi/boom'
import { createRemoteJWKSet, jwtVerify } from 'jose'

const bearerPrefix = 'Bearer '

const webIdentityScheme = (_server, { jwksUri, issuer, audience, subject }) => {
  const publicKeys = createRemoteJWKSet(new URL(jwksUri))

  return {
    authenticate: async (request, h) => {
      const { authorization } = request.headers

      if (!authorization?.startsWith(bearerPrefix)) {
        throw Boom.unauthorized('Missing bearer token', 'Bearer')
      }

      try {
        const { payload } = await jwtVerify(
          authorization.slice(bearerPrefix.length),
          publicKeys,
          { issuer, audience, subject, algorithms: ['RS256'] }
        )

        return h.authenticated({ credentials: payload })
      } catch (error) {
        request.logger.warn(error, 'Web identity token rejected')
        throw Boom.unauthorized('Invalid token', 'Bearer')
      }
    }
  }
}

/**
 * Adds the `web-identity` auth strategy: only accepts calls carrying an AWS STS web identity token that was issued
 * to `subject` (the calling service's IAM role) for `audience` (this service).
 */
export const webIdentityAuth = {
  plugin: {
    name: 'web-identity-auth',
    register(server, options) {
      server.auth.scheme('web-identity', webIdentityScheme)
      server.auth.strategy('web-identity', 'web-identity', options)
    }
  }
}
