'use strict';

// Entrypoint for a Kubernetes Job. The app creates the Job with ORG_ID and JOB_ID in its
// environment (src/lib/server/services/functions.service.ts); this runs the same function
// DigitalOcean would, and exits non-zero when it fails so the Job shows as failed.

const { main } = require('./index');

main({ orgId: process.env.ORG_ID, jobId: process.env.JOB_ID })
	.then((result) => {
		process.exit(result && result.statusCode >= 400 ? 1 : 0);
	})
	.catch(() => {
		process.exit(1);
	});
