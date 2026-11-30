import { SignJWT, jwtVerify } from 'jose';

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || 'tapfolio-secure-jwt-secret-key-2026-06-06'
);

export interface JWTPayloadData {
  userId: number;
  email: string;
  isAdmin?: boolean;
  role?: string;
  permissions?: Record<string, boolean>;
}

export async function signJWT(payload: JWTPayloadData) {
  return new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(SECRET);
}

export async function verifyJWT(token: string) {
  try {
    const { payload } = await jwtVerify(token, SECRET);
    return payload as unknown as JWTPayloadData;
  } catch (error) {
    return null;
  }
}
