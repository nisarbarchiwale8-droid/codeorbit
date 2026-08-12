import { config } from '../config.js';

// Mail transport isolated behind a single module (NFR: maintainability).
// The dev transport logs the reset link to the server console; swap this file
// for a real SMTP/SES/Resend integration in production.
export async function sendPasswordReset(email, token) {
  const link = `${config.clientOrigin}/reset?token=${encodeURIComponent(token)}`;
  console.log('────────────────────────────────────────────────');
  console.log(`[mail] Password reset requested for ${email}`);
  console.log(`[mail] Reset link (valid 30 min): ${link}`);
  console.log('────────────────────────────────────────────────');
}
