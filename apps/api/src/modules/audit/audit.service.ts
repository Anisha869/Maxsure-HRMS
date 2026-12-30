import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@prisma/client';

export interface AuditLogInput {
  companyId: string;
  userId?: string;
  userEmail?: string;
  action: string;
  entity: string;
  entityId?: string;
  changes?: Record<string, unknown>;
  ipAddress?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditLogInput) {
    try {
      await this.prisma.auditLog.create({
        data: {
          companyId: input.companyId,
          userId: input.userId,
          userEmail: input.userEmail,
          action: input.action,
          entity: input.entity,
          entityId: input.entityId,
          changesJson: input.changes ? (input.changes as Prisma.InputJsonValue) : undefined,
          ipAddress: input.ipAddress,
        },
      });
    } catch {
      // Never block primary request if audit write fails during transient issue
    }
  }

  async findAll(companyId: string, filters: { entity?: string; action?: string; limit?: number }) {
    const take = Math.min(Number(filters.limit) || 100, 250);
    return this.prisma.auditLog.findMany({
      where: {
        companyId,
        ...(filters.entity ? { entity: filters.entity } : {}),
        ...(filters.action ? { action: filters.action } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }
}
