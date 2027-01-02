/** A token invite link: anyone with `/invite/{id}` can join until it expires. */
export interface InviteLink {
	id: string;
	created_at: string;
	expires_at: string | null;
}

/** An organization's invite links and whether its open slug invite is on. */
export interface InviteSettings {
	links: InviteLink[];
	slugInviteEnabled: boolean;
}
