/**
 * AWS Lambda entry factory for API Gateway HTTP API (payload format 2.0).
 *
 * Each function under handlers/ calls this with its own route group. The SAM
 * template sets TABLE_NAME, CORS_ORIGIN and the function's least-privilege
 * IAM role; there are no credentials or table names in code.
 *
 * DynamoStore is the ONLY storage used here. MemoryStore is never imported by
 * the Lambda code path.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createApp } from './app.mjs';
import { DynamoStore } from './store/dynamoStore.mjs';

export function createLambdaHandler({ routes }) {
  let cachedApp = null;

  function getApp() {
    if (cachedApp) return cachedApp;

    const tableName = process.env.TABLE_NAME;
    if (!tableName) throw new Error('TABLE_NAME environment variable is missing.');

    const client = DynamoDBDocumentClient.from(
      new DynamoDBClient({ region: process.env.AWS_REGION || 'us-east-1' }),
      { marshallOptions: { removeUndefinedValues: true } },
    );

    cachedApp = createApp({
      store: new DynamoStore({ client, tableName }),
      corsOrigin: process.env.CORS_ORIGIN || '*',
      adminKey: process.env.ADMIN_KEY || '',
      logger: console,
      routes,
    });
    return cachedApp;
  }

  return async (event = {}) => {
    const method = event.requestContext?.http?.method || event.httpMethod || 'GET';
    const path = event.rawPath || event.path || '/';
    const query = event.queryStringParameters || {};
    const requestId = event.requestContext?.requestId || 'unknown';

    let body = event.body;
    if (typeof body === 'string' && event.isBase64Encoded) {
      body = Buffer.from(body, 'base64').toString('utf8');
    }

    try {
      return await getApp().handle({
        method,
        path,
        query,
        body: body ?? undefined,
        headers: event.headers || {},
        requestId,
      });
    } catch (error) {
      console.error('[blanketrun] handler setup failed', {
        requestId,
        error: error?.stack || String(error),
      });
      return {
        statusCode: 500,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        },
        body: JSON.stringify({
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Something went wrong on our side. Please try again.',
            requestId,
          },
        }),
      };
    }
  };
}
