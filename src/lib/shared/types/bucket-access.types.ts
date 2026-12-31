export interface BucketGrantee {
	type: 'role' | 'user';
	id: string;
}

/** A role or member as the bucket's Access tab shows them. Lists hold BUCKET_PERMISSIONS keys. */
export interface BucketAccessEntry extends BucketGrantee {
	name: string;
	/** A member's email address. */
	email?: string;
	system_key: 'admin' | 'everyone' | null;
	/** Whether they can already do something here, so belong on the list. */
	listed: boolean;
	/** Whether the caller may change what they can do here. */
	editable: boolean;
	/** Set to Allow for this bucket. */
	permissions: string[];
	/** Set to Deny for this bucket. */
	denied: string[];
	/** Allowed to them across the organization, which this bucket inherits. */
	inherited: string[];
}

export interface BucketAccess {
	entries: BucketAccessEntry[];
	/** Permissions the caller may not allow here, because they do not hold them. */
	noAllow: string[];
}

/** A grant as the Access tab reads it. */
export interface GrantRow {
	grantee_type: 'role' | 'user';
	grantee_id: string;
	bucket_id: string | null;
	actions: string[];
	denied: string[];
}
