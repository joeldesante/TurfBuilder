/** How the members page can be ordered. The first is the default. */
export const MEMBER_SORTS = ['name', 'newest', 'oldest'] as const;

export type MemberSort = (typeof MEMBER_SORTS)[number];
