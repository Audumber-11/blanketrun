/** Lambda handler for /donations routes. IAM: read/write on donations + activity. */
import { createLambdaHandler } from '../lambda.mjs';

export const handler = createLambdaHandler({ routes: ['donations'] });
