import crypto from 'crypto';

export interface ActiveSession {
  session_id: string;
  user_id: string;
  role: string;
  created_at: Date;
}

const activeSessions = new Map<string, ActiveSession>();

export function createSession(userId: string, role: string): string {
  const sessionId = crypto.randomUUID();
  activeSessions.set(sessionId, {
    session_id: sessionId,
    user_id: userId,
    role,
    created_at: new Date(),
  });
  return sessionId;
}

export function isSessionActive(
  sessionId: string | undefined,
  userId: string
): boolean {
  if (!sessionId) return false;
  const session = activeSessions.get(sessionId);
  if (!session) return false;
  return session.user_id === userId;
}

export function revokeSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  activeSessions.delete(sessionId);
}

export function revokeAllUserSessions(userId: string): void {
  for (const [sid, session] of activeSessions.entries()) {
    if (session.user_id === userId) {
      activeSessions.delete(sid);
    }
  }
}
