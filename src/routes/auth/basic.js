export const basic = {
  method: 'GET',
  path: '/auth/basic',
  options: {
    auth: 'basic'
  },
  handler: (request, h) =>
    h.response({
      message: 'success',
      caller: request.auth.credentials.username
    })
}
