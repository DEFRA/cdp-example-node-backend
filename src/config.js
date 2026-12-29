import convict from 'convict'
import convictFormatWithValidator from 'convict-format-with-validator'

import { convictValidateMongoUri } from '#/common/helpers/convict/validate-mongo-uri.js'

convict.addFormat(convictValidateMongoUri)
convict.addFormats(convictFormatWithValidator)

const isProduction = process.env.NODE_ENV === 'production'
const isTest = process.env.NODE_ENV === 'test'

export const config = convict({
  serviceVersion: {
    doc: 'The service version, this variable is injected into your docker container in CDP environments',
    format: String,
    nullable: true,
    default: null,
    env: 'SERVICE_VERSION'
  },
  host: {
    doc: 'The IP address to bind',
    format: 'ipaddress',
    default: '0.0.0.0',
    env: 'HOST'
  },
  port: {
    doc: 'The port to bind',
    format: 'port',
    default: 3049,
    env: 'PORT'
  },
  serviceName: {
    doc: 'Api Service Name',
    format: String,
    default: 'cdp-example-node-backend'
  },
  cdpEnvironment: {
    doc: 'The CDP environment the app is running in. With the addition of "local" for local development',
    format: [
      'local',
      'infra-dev',
      'management',
      'dev',
      'test',
      'perf-test',
      'ext-test',
      'prod'
    ],
    default: 'local',
    env: 'ENVIRONMENT'
  },
  log: {
    isEnabled: {
      doc: 'Is logging enabled',
      format: Boolean,
      default: !isTest,
      env: 'LOG_ENABLED'
    },
    level: {
      doc: 'Logging level',
      format: ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'],
      default: isProduction ? 'info' : 'debug',
      env: 'LOG_LEVEL'
    },
    format: {
      doc: 'Format to output logs in',
      format: ['ecs', 'pino-pretty'],
      default: isProduction ? 'ecs' : 'pino-pretty',
      env: 'LOG_FORMAT'
    },
    redact: {
      doc: 'Log paths to redact',
      format: Array,
      default: isProduction
        ? ['req.headers.authorization', 'req.headers.cookie', 'res.headers']
        : ['req', 'res', 'responseTime']
    }
  },
  mongo: {
    mongoUrl: {
      doc: 'URI for mongodb',
      format: String,
      default: 'mongodb://127.0.0.1:27017/',
      env: 'MONGO_URI'
    },
    databaseName: {
      doc: 'database for mongodb',
      format: String,
      default: 'cdp-example-node-backend',
      env: 'MONGO_DATABASE'
    },
    mongoOptions: {
      retryWrites: {
        doc: 'Enable Mongo write retries, overrides mongo URI when set.',
        format: Boolean,
        default: false,
        nullable: true,
        env: 'MONGO_RETRY_WRITES'
      },
      readPreference: {
        doc: 'Mongo read preference, overrides mongo URI when set.',
        format: [
          'primary',
          'primaryPreferred',
          'secondary',
          'secondaryPreferred',
          'nearest'
        ],
        default: 'secondary',
        nullable: true,
        env: 'MONGO_READ_PREFERENCE'
      }
    }
  },
  cdpBaseApiUrl: {
    doc: 'Hostname of the CDP platform API (e.g. the Cognito credentials API), injected in CDP environments',
    format: String,
    nullable: true,
    default: null,
    env: 'CDP_API_BASE_URL'
  },
  cdpCognitoMock: {
    doc: 'Use an in-memory mock of the CDP Cognito credentials API instead of the real one. For local development and testing only',
    format: Boolean,
    default: false,
    env: 'CDP_COGNITO_MOCK'
  },
  auth: {
    trustedService: {
      doc: 'The only CDP service allowed to call endpoints that use the basic or web-identity auth strategies',
      format: String,
      default: 'cdp-example-node-frontend'
    },
    basic: {
      password: {
        doc: 'Password shared with the trusted service. Set the same secret on both services in the Portal',
        format: String,
        nullable: true,
        default: isProduction ? null : 'local-only-password',
        sensitive: true,
        env: 'SERVICE_AUTH_PASSWORD'
      }
    },
    webIdentity: {
      jwksUri: {
        doc: 'Public keys used to verify web identity tokens, injected in CDP environments. Defaults to Floci',
        format: String,
        default:
          'http://localhost:4566/_floci/sts/web-identity/11111111-1111-4111-8111-111111111111/.well-known/jwks.json',
        env: 'CDP_JWT_JWKS_URI'
      },
      issuer: {
        doc: 'Expected issuer of web identity tokens, injected in CDP environments',
        format: String,
        default:
          'https://11111111-1111-4111-8111-111111111111.tokens.sts.global.api.aws',
        env: 'CDP_JWT_ISSUER'
      }
    }
  },
  awsAccount: {
    doc: 'AWS account the service runs in, injected in CDP environments',
    format: String,
    default: '000000000000',
    env: 'AWS_ACCOUNT'
  },
  httpProxy: {
    doc: 'HTTP Proxy URL',
    format: String,
    nullable: true,
    default: null,
    env: 'CDP_HTTP_PROXY'
  },
  httpsProxy: {
    doc: 'HTTPS Proxy URL',
    format: String,
    nullable: true,
    default: null,
    env: 'CDP_HTTPS_PROXY'
  },
  tracing: {
    header: {
      doc: 'CDP tracing header name',
      format: String,
      default: 'x-cdp-request-id',
      env: 'TRACING_HEADER'
    }
  }
})

config.validate({ allowed: 'strict' })
