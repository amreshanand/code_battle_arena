export interface PasswordResetEmailPayload {
  to: string;
  username: string;
  resetUrl: string;
  expiresInMinutes: number;
}

export interface EmailProvider {
  readonly name: string;
  sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<void>;
}
