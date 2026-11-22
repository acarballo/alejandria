import type { Request } from 'express';
import type { SessionUser } from '@alejandria/shared';

export interface AuthenticatedRequest extends Request {
  user: SessionUser;
}
