/** Mail services BOARDED can connect to with an app password, and how a user gets one. */
export interface MailProvider {
  id: 'gmail' | 'yahoo' | 'icloud' | 'other';
  label: string;
  /** Null for "other": the user types the server. */
  host: string | null;
  port: number;
  steps: { text: string; link?: { label: string; href: string } }[];
}

export const MAIL_PROVIDERS: MailProvider[] = [
  {
    id: 'gmail',
    label: 'Gmail',
    host: 'imap.gmail.com',
    port: 993,
    steps: [
      {
        text: 'Make sure 2-Step Verification is on for your Google account.',
        link: {
          label: 'Check 2-Step Verification',
          href: 'https://myaccount.google.com/signinoptions/twosv',
        },
      },
      {
        text: 'Open App passwords, type "Boarded" as the name and press Create.',
        link: { label: 'Open App passwords', href: 'https://myaccount.google.com/apppasswords' },
      },
      { text: 'Copy the 16-letter password Google shows and paste it below.' },
    ],
  },
  {
    id: 'yahoo',
    label: 'Yahoo Mail',
    host: 'imap.mail.yahoo.com',
    port: 993,
    steps: [
      {
        text: 'Open your Yahoo account security page.',
        link: { label: 'Open Yahoo security', href: 'https://login.yahoo.com/account/security' },
      },
      { text: 'Choose "Generate app password" and name it "Boarded".' },
      { text: 'Copy the password Yahoo shows and paste it below.' },
    ],
  },
  {
    id: 'icloud',
    label: 'iCloud Mail',
    host: 'imap.mail.me.com',
    port: 993,
    steps: [
      {
        text: 'Sign in to your Apple account.',
        link: { label: 'Open Apple account', href: 'https://account.apple.com/' },
      },
      { text: 'Under Sign-In and Security, open App-Specific Passwords and add "Boarded".' },
      { text: 'Copy the password Apple shows and paste it below.' },
    ],
  },
  {
    id: 'other',
    label: 'Other',
    host: null,
    port: 993,
    steps: [
      { text: 'Ask your mail provider for its IMAP server name and an app password.' },
      { text: 'Enter them below. Your normal password usually will not work.' },
    ],
  },
];
