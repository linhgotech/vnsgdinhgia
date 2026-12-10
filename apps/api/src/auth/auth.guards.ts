import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import type { VnsgUserRole } from '@valuos/shared-types';
import { getVnsgEnv } from '../config/env';
import { VnsgDomainException } from '../common/envelope';
import { recordAuthenticatedTrafficHit } from '../root-admin/traffic-tracker';

export const VNSG_ROLES_KEY = 'vnsg_roles';
export const VnsgRoles = (...roles: VnsgUserRole[]) => SetMetadata(VNSG_ROLES_KEY, roles);

export interface AuthenticatedVnsgUser {
  userId: string;
  tenantId: string;
  email: string;
  role: VnsgUserRole;
  mfaVerified: boolean;
}

export interface VnsgAuthenticatedRequest extends Request {
  vnsgUser?: AuthenticatedVnsgUser;
}

@Injectable()
export class VnsgJwtAuthGuard implements CanActivate {
  public canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<VnsgAuthenticatedRequest>();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_TOKEN_MISSING',
        'Thiếu Bearer Access Token.',
      );
    }

    const token = authHeader.slice(7).trim();
    try {
      const env = getVnsgEnv();
      const decoded = jwt.verify(token, env.VNSG_JWT_SECRET, {
        algorithms: ['HS256'],
      }) as AuthenticatedVnsgUser;
      if (!decoded.userId || !decoded.tenantId || !decoded.role) {
        throw new Error('Malformed token claims');
      }
      req.vnsgUser = {
        userId: decoded.userId,
        tenantId: decoded.tenantId,
        email: decoded.email,
        role: decoded.role,
        mfaVerified: Boolean(decoded.mfaVerified),
      };
      recordAuthenticatedTrafficHit({
        userId: decoded.userId,
        tenantId: decoded.tenantId,
        email: decoded.email,
        role: decoded.role,
        path: req.originalUrl?.split('?')[0] ?? req.path ?? '/api/v1',
        method: req.method ?? 'GET',
        ip: req.ip ?? req.socket?.remoteAddress,
      });
      return true;
    } catch {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_TOKEN_INVALID',
        'Access Token không hợp lệ hoặc đã hết hạn.',
      );
    }
  }
}

@Injectable()
export class VnsgRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<VnsgUserRole[]>(VNSG_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }
    const req = context.switchToHttp().getRequest<VnsgAuthenticatedRequest>();
    const user = req.vnsgUser;
    if (!user) {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_CONTEXT_MISSING',
        'Không tìm thấy phiên người dùng đã xác thực.',
      );
    }
    const isRootOnly = requiredRoles.length === 1 && requiredRoles[0] === 'ROOT_ADMIN';
    if (user.role === 'ROOT_ADMIN') {
      return true;
    }
    if (
      !isRootOnly &&
      (user.role === 'SUPER_ADMIN' ||
        requiredRoles.includes(user.role) ||
        (user.role === 'DEPUTY_DIRECTOR' && requiredRoles.includes('DIRECTOR')))
    ) {
      return true;
    }
    throw new VnsgDomainException(
      HttpStatus.FORBIDDEN,
      'RBAC_FORBIDDEN',
      `Vai trò ${user.role} không có quyền thực hiện thao tác này.`,
    );
  }
}
