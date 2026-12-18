import type { Request, Response, NextFunction } from 'express';

interface BucketEntry {
  timestamps: number[];
}

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_MINUTE = 25;
const buckets = new Map<string, BucketEntry>();

export function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = buckets.get(clientIp) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((ts) => now - ts < WINDOW_MS);

  if (entry.timestamps.length >= MAX_REQUESTS_PER_MINUTE) {
    res.status(429).json({
      error: 'Too many requests in one minute. Please wait a moment before asking the next question.',
    });
    return;
  }

  entry.timestamps.push(now);
  buckets.set(clientIp, entry);

  if (buckets.size > 2000) {
    for (const [key, value] of buckets.entries()) {
      if (value.timestamps.every((ts) => now - ts >= WINDOW_MS)) {
        buckets.delete(key);
      }
    }
  }

  next();
}
