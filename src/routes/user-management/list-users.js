import { listUsers as listUsersService } from '#/services/cognito-user-management/user-management-service.js'

export const listUsers = {
  method: 'GET',
  path: '/user-management/users',
  handler: async (request, h) => {
    const users = await listUsersService({ db: request.db })

    return h.response({ message: 'success', users })
  }
}
