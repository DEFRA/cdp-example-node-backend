import Boom from '@hapi/boom'

import { getUser as getUserService } from '#/services/cognito-user-management/user-management-service.js'
import { deps, nameParams } from '#/routes/user-management/helpers.js'

export const getUser = {
  method: 'GET',
  path: '/user-management/users/{name}',
  options: { validate: nameParams },
  handler: async (request, h) => {
    const user = await getUserService(deps(request), request.params.name)

    if (user === null) {
      return Boom.notFound()
    }

    return h.response({ message: 'success', user })
  }
}
