import type { z } from 'zod';
import type { PhotoUploadSchema } from '$lib/server/services/canvassing/photos.service';

export type PhotoUpload = z.infer<typeof PhotoUploadSchema>;
