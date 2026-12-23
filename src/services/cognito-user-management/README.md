# Cognito user pool management examples

The following example shows how to integrate an AWS Cognito User pool with CDP service.
The AWS cognito user pool API isn't available directly to tenant services, instead calls to it are made via the CDP API which provides a managed facade onto common Cognito user pool functionality.
The CDP API is available in all environments (base url to it is available via the `CDP_API_BASE_URL` environment variable in all environments).

## Layout

`src/services/cognito-user-management/client/cdp-cognito-client.js` - A reference client for calling the CDP API to manage cognito user pools.
`src/services/cognito-user-management/client/mock-cdp-cognito-client.js` - An in-memory mock version of the CDP API for testing/running locally.
`src/services/cognito-user-management/user-management-service.js` - An example of how to integrate the cognito client with an applications.
`src/routes/user-management` - Hapi API exposing combined user management API.

Also see:
`src/config.js` - Config binding for `CDP_API_BASE_URL` and `CDP_COGNITO_MOCK`.
`src/plugins/cdp-cognito.js` - Hapi plugin for adding the cognito client to the request and server objects.

The example covers the full lifecycle of managing a user with cognito credentials alongside application specific user data, which is stored in mongo.

- Creation, which creates both the record in the service's database, requesting a new cognito token and linking the database record to the cognito id
- Querying, which pulls data from the local database as well as the cognito API
- Rotating secrets, which creates a new token for an existing user, and optionally revokes the old credentials
- Deletion, which removes both the user from the database and cognito

## Intended use

The example was designed with either an Admin UI or a user facing self-service UI in mind.
Once a user is created you will need to decide how to get their credentials to them.

## Out of scope

The example omits some functionality that you will likely need in a fully productionized application:

### Authorization

The user is linked to a cognito login, but applying restrictions & access control is outside the scope of this example.

### Service-to-service auth

Since the API creates and returns a token you will want to ensure calls from any frontend to your backend are authenticated.

### Token transport/storage

This example assumes the token will be presented back to the requester once and that the requester will be responsible for storing the token from then on.
We would not advise storing the token in your backend's database after it has been provisioned.

## Running locally

The real client needs `CDP_BASE_API_URL` and AWS credentials, so it only works inside CDP.
To try the user management routes locally, set `CDP_COGNITO_MOCK=true` to swap in
`client/mock-cdp-cognito-client.js`, an in-memory implementation of the same interface:

```bash
CDP_COGNITO_MOCK=true npm run dev
```

Mock clients and secrets are held in memory and lost on restart. Never enable this in a deployed environment.
