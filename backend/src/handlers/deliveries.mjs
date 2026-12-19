/** Lambda handler for /deliveries routes. IAM: read/write plus transactions on the table. */
import { createLambdaHandler } from '../lambda.mjs';

export const handler = createLambdaHandler({ routes: ['deliveries'] });
