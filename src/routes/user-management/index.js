import { createUser } from '#/routes/user-management/create-user.js'
import { deleteUser } from '#/routes/user-management/delete-user.js'
import { getUser } from '#/routes/user-management/get-user.js'
import { listUsers } from '#/routes/user-management/list-users.js'
import { rotateCredentials } from '#/routes/user-management/rotate-credentials.js'

export const userManagementRoutes = [
  listUsers,
  createUser,
  getUser,
  rotateCredentials,
  deleteUser
]
