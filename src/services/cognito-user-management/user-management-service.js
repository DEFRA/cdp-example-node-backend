/**
 * Example of combining Cognito client provisioning (via the CDP credentials
 * API) with the service's own records in MongoDB.
 *
 * Each user in our `users` collection maps to one Cognito user pool client:
 * the user's `name` is the Cognito client name (which the write routes of the
 * credentials API are keyed on) and we store the Cognito `clientId` alongside
 * our own data, so tokens issued to that client can be tied back to the user,
 * e.g. for access control.
 *
 * Client secrets are only ever returned by create and rotate. They are
 * returned to the caller once and never stored or logged here.
 *
 * Every function takes its dependencies as the first argument:
 * @typedef {object} Deps
 * @property {import('mongodb').Db} db
 * @property {ReturnType<typeof import('./client/cdp-cognito-client.js').createCdpCognitoClient>} cdpCognitoClient
 * @property {import('pino').Logger} logger
 */

const collection = 'users'
const projection = { _id: 0 }

/**
 * @param {Deps} deps
 * @param {{ name: string, email: string }} user
 * @return {Promise<{ user: object, credentials: { clientId: string, clientSecret: string } } | null>}
 *   null if a user or Cognito client with that name already exists
 */
export async function createUser({ db, cdpCognitoClient, logger }, user) {
  // Check our own records first, so we don't call Cognito for a known user.
  if (await db.collection(collection).findOne({ name: user.name })) {
    return null
  }

  // 1. Create the Cognito client. The API skips names that already exist and
  //    returns only new clients, so an empty result means the client exists
  //    already and its secret cannot be recovered.
  const [client] = await cdpCognitoClient.createClients([user.name])
  if (!client) {
    return null
  }

  // 2. Store the Cognito client id against our own record.
  const now = new Date()
  const record = {
    name: user.name,
    email: user.email,
    clientId: client.client_id,
    createdAt: now,
    updatedAt: now
  }

  try {
    await db.collection(collection).insertOne({ ...record })
  } catch (error) {
    // Don't leave a Cognito client behind with a secret nobody holds: remove
    // it so the request can be retried from scratch.
    await cdpCognitoClient
      .deleteClients([user.name])
      .catch((deleteError) =>
        logger.error(
          deleteError,
          `Failed to remove Cognito client ${client.client_id} after the user could not be saved`
        )
      )
    throw error
  }

  logger.info(`Created Cognito client ${client.client_id} for ${user.name}`)

  // 3. Return the credentials. This is the only time the secret is available:
  //    show it to the requester or send it on, but don't store or log it.
  return {
    user: record,
    credentials: {
      clientId: client.client_id,
      clientSecret: client.client_secret
    }
  }
}

/**
 * @param {Pick<Deps, 'db'>} deps
 */
export async function listUsers({ db }) {
  return db.collection(collection).find({}, { projection }).toArray()
}

/**
 * Our record for the user, plus the metadata (id and creation date) of the
 * secrets Cognito holds for them. Useful before rotating or purging.
 * @param {Pick<Deps, 'db' | 'cdpCognitoClient'>} deps
 * @param {string} name
 */
export async function getUser({ db, cdpCognitoClient }, name) {
  const user = await db.collection(collection).findOne({ name }, { projection })
  if (!user) {
    return null
  }

  const client = await cdpCognitoClient.getClient(user.clientId)

  return { ...user, clientSecrets: client?.client_secrets ?? [] }
}

/**
 * Issues a new secret. The previous one keeps working until it is purged,
 * so consumers can switch over without downtime.
 * @param {Deps} deps
 * @param {string} name
 * @param {boolean} revokeOldCredentials
 * @return {Promise<{ clientId: string, clientSecret: string } | null>} null if the user doesn't exist
 */
export async function rotateUserCredentials(
  { db, cdpCognitoClient, logger },
  name,
  revokeOldCredentials = false
) {
  const user = await db.collection(collection).findOne({ name })
  if (!user) {
    return null
  }

  const [client] = await cdpCognitoClient.rotateClientCredentials([name])
  if (!client) {
    // The API skips clients that don't exist, so our record is out of step
    // with Cognito.
    throw new Error(`User ${name} has no Cognito client to rotate`)
  }

  await db
    .collection(collection)
    .updateOne(
      { name },
      { $set: { credentialsRotatedAt: new Date(), updatedAt: new Date() } }
    )

  logger.info(`Rotated credentials for Cognito client ${client.client_id}`)

  // Optionally invalidate the old credentials
  if (revokeOldCredentials) {
    await cdpCognitoClient.purgeOldClientCredentials([name])
    logger.info(`Purged old credentials for Cognito client ${user.clientId}`)
  }

  return { clientId: client.client_id, clientSecret: client.client_secret }
}

/**
 * @param {Deps} deps
 * @param {string} name
 * @return {Promise<boolean>} false if the user doesn't exist
 */
export async function deleteUser({ db, cdpCognitoClient, logger }, name) {
  const user = await db.collection(collection).findOne({ name })
  if (!user) {
    return false
  }

  // Revoke the credentials first: if removing our record then fails, the
  // call can be retried safely because deleting clients is idempotent.
  await cdpCognitoClient.deleteClients([name])
  await db.collection(collection).deleteOne({ name })

  logger.info(`Deleted user ${name} and Cognito client ${user.clientId}`)

  return true
}
