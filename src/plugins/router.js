import { basic } from '#/routes/auth/basic.js'
import { webIdentity } from '#/routes/auth/web-identity.js'
import { health } from '#/routes/health.js'
import { testEndpoints } from '#/routes/test-endpoints.js'
import { uploads } from '#/routes/uploads/index.js'
import { userManagementRoutes } from '#/routes/user-management/index.js'

export const router = {
  plugin: {
    name: 'router',
    register: (server, _options) => {
      server.route(
        [health, basic, webIdentity].concat(
          uploads,
          userManagementRoutes,
          testEndpoints
        )
      )
    }
  }
}
