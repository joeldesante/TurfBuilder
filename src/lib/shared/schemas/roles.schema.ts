import { z } from 'zod';

const name = z.string().trim().min(1, 'Enter a role name.').max(100, 'That name is too long.');
const description = z.string().trim().max(1000, 'That description is too long.');

export const roleDetailsSchema = z.object({ name, description });
export const updateRoleSchema = roleDetailsSchema.partial();
export const roleOrderSchema = z.object({ role_ids: z.array(z.uuid()).max(500) });

export type RoleDetails = z.infer<typeof roleDetailsSchema>;
