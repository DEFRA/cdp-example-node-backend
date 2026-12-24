import Joi from 'joi'
import Boom from '@hapi/boom'

// The user's name is used as the Cognito client name, so it has to be a valid
// Cognito client name. Spaces are allowed by Cognito but excluded here to keep
// names URL-friendly.
export const name = Joi.string()
  .pattern(/^[\w+=,.@-]+$/)
  .max(128)
  .required()

export const nameParams = { params: Joi.object({ name }) }

export function deps(request) {
  if (!request.cdpCognitoClient) {
    throw Boom.serviceUnavailable('Cognito user management is not configured')
  }

  return {
    db: request.db,
    cdpCognitoClient: request.cdpCognitoClient,
    logger: request.logger
  }
}

// Responses that carry a client secret must never be cached.
export const noCache = (response) =>
  response.header('cache-control', 'no-store')
