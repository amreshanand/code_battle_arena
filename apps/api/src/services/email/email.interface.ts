export interface PasswordResetEmailPayload {
  to: string;
  username: string;
  resetUrl: string;
  expiresInMinutes: number;
}

export interface VerificationEmailPayload {
  to: string;
  username: string;
  verifyUrl: string;
  expiresInHours: number;
}

export interface EmailProvider {
  readonly name: string;
  sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<void>;
  sendVerificationEmail(payload: VerificationEmailPayload): Promise<void>;
}
