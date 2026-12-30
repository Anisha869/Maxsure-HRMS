import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';

interface Bucket {
  count: number;
  resetAt: number;
}

const ipBuckets = new Map<string, Bucket>();
const failedLoginBuckets = new Map<string, Bucket>();

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_AUTH_REQUESTS_PER_IP = 30;
const MAX_FAILED_LOGINS_PER_ACCOUNT = 8;

export function recordFailedLogin(ip: string, email: string) {
  const key = `${ip}:${email.toLowerCase().trim()}`;
  const now = Date.now();
  const cur = failedLoginBuckets.get(key);
  if (!cur || cur.resetAt < now) {
    failedLoginBuckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    cur.count += 1;
  }
}

export function clearFailedLogins(ip: string, email: string) {
  failedLoginBuckets.delete(`${ip}:${email.toLowerCase().trim()}`);
}

export function isAccountLocked(ip: string, email: string): boolean {
  const key = `${ip}:${email.toLowerCase().trim()}`;
  const cur = failedLoginBuckets.get(key);
  if (!cur) return false;
  if (cur.resetAt < Date.now()) {
    failedLoginBuckets.delete(key);
    return false;
  }
  return cur.count >= MAX_FAILED_LOGINS_PER_ACCOUNT;
}

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const ip = req.ip || req.headers?.['x-forwarded-for'] || 'unknown';
    const now = Date.now();

    const cur = ipBuckets.get(String(ip));
    if (!cur || cur.resetAt < now) {
      ipBuckets.set(String(ip), { count: 1, resetAt: now + WINDOW_MS });
    } else {
      cur.count += 1;
      if (cur.count > MAX_AUTH_REQUESTS_PER_IP) {
        throw new HttpException(
          'Too many authentication attempts. Please wait 15 minutes and try again.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const email = req.body?.email;
    if (typeof email === 'string' && isAccountLocked(String(ip), email)) {
      throw new HttpException(
        'Account temporarily locked after multiple failed sign-in attempts. Please wait 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
