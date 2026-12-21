import Joi from 'joi'
import Boom from '@hapi/boom'

import { statusCodes } from '#/common/constants/status-codes.js'
import { createUser as createUserService } from '#/services/cognito-user-management/user-management-service.js'
import { deps, name, noCache } from '#/routes/user-management/helpers.js'

export const createUser = {
  method: 'POST',
  path: '/user-management/users',
  options: {
    validate: {
      payload: Joi.object({
        name,
        email: Joi.string().email().required()
      })
    }
  },
  handler: async (request, h) => {
    const created = await createUserService(deps(request), request.payload)

    if (created === null) {
      return Boom.conflict(`User ${request.payload.name} already exists`)
    }

    return noCache(
      h.response({ message: 'success', ...created }).code(statusCodes.created)
    )
  }
}
