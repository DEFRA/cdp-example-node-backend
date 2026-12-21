import Joi from 'joi'
import Boom from '@hapi/boom'

import { rotateUserCredentials } from '#/services/cognito-user-management/user-management-service.js'
import { deps, name, noCache } from '#/routes/user-management/helpers.js'

export const rotateCredentials = {
  method: 'POST',
  path: '/user-management/rotate-credentials',
  options: {
    validate: {
      payload: Joi.object({
        name
      })
    }
  },
  handler: async (request, h) => {
    const credentials = await rotateUserCredentials(
      deps(request),
      request.payload.name
    )

    if (credentials === null) {
      return Boom.notFound()
    }

    return noCache(h.response({ message: 'success', credentials }))
  }
}
