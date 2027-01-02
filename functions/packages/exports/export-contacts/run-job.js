'use strict';

// Entrypoint for a Kubernetes Job. The app creates the Job with ORG_ID and EXPORT_ID in its
// environment (src/lib/server/services/extensions/functions.service.ts); this runs the same
// function DigitalOcean would, and exits non-zero when it fails so the Job shows as failed.

const { main } = require('./index');

main({ orgId: process.env.ORG_ID, exportId: process.env.EXPORT_ID })
	.then((result) => {
		process.exit(result && result.statusCode >= 400 ? 1 : 0);
	})
	.catch(() => {
		process.exit(1);
	});
