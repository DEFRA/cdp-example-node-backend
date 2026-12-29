export const webIdentity = {
  method: 'GET',
  path: '/auth/web-identity',
  options: {
    auth: 'web-identity'
  },
  handler: (request, h) =>
    h.response({ message: 'success', caller: request.auth.credentials.sub })
}
