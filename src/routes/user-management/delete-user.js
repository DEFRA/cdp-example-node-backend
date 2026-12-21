import Boom from '@hapi/boom'

import { statusCodes } from '#/common/constants/status-codes.js'
import { deleteUser as deleteUserService } from '#/services/cognito-user-management/user-management-service.js'
import { deps, nameParams } from '#/routes/user-management/helpers.js'

export const deleteUser = {
  method: 'DELETE',
  path: '/user-management/users/{name}',
  options: { validate: nameParams },
  handler: async (request, h) => {
    const deleted = await deleteUserService(deps(request), request.params.name)

    if (!deleted) {
      return Boom.notFound()
    }

    return h.response().code(statusCodes.noContent)
  }
}
