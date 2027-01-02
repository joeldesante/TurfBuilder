export interface MailSettings {
	transport: string;
	domain: string;
	applicationName: string;
	sesRegion: string;
	smtpHost: string;
	smtpPort: number;
	smtpSecure: boolean;
}

export type Transport = 'direct' | 'ses' | 'smtp';

export interface EmailTemplate {
	subject: string;
	html_body: string;
}
