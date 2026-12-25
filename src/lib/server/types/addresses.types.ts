import type { AddressFields } from '$lib/schemas/address.schema';

export interface CurrentAddress extends AddressFields {
	id: string;
	entity_id: string;
}
