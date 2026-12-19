/** Lambda handler for /dashboard/stats and /health. IAM: read-only on the table. */
import { createLambdaHandler } from '../lambda.mjs';

export const handler = createLambdaHandler({ routes: ['dashboard'] });
