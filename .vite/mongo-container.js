import { MongoDBContainer } from '@testcontainers/mongodb'

const mongoImage = 'mongo:7.0.28'

export async function setup(project) {
  const mongo = await new MongoDBContainer(mongoImage).start()

  project.provide(
    'mongoUri',
    `${mongo.getConnectionString()}/?directConnection=true`
  )

  return async () => {
    await mongo.stop()
  }
}
