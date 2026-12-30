import { Controller, ForbiddenException, Get, NotFoundException, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from './storage.service';
import { AuditService } from '../audit/audit.service';
import { hasPerm } from '../../common/helpers/rbac-scope.helper';
import { CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@ApiTags('Storage')
@ApiBearerAuth()
@Controller('storage')
export class StorageController {
  constructor(
    private readonly storage: StorageService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async assertFileAccess(user: AuthUser, key: string) {
    if (!key || key.includes('..') || !key.startsWith(`${user.companyId}/`)) {
      throw new NotFoundException('Document not found in your organization');
    }

    // Privileged HR/Admin/Recruitment roles with explicit permission may access scoped docs
    if (hasPerm(user, 'employees.sensitive.view') || hasPerm(user, 'onboarding.records.manage')) {
      return;
    }

    // Check employee document ownership
    const doc = await this.prisma.employeeDocument.findFirst({
      where: { companyId: user.companyId, storageKey: key },
    });
    if (doc && doc.employeeId && doc.employeeId === user.employeeId) {
      return;
    }

    // Check candidate resume access for authorized recruiters
    if (hasPerm(user, 'recruitment.candidates.view')) {
      const cand = await this.prisma.candidate.findFirst({
        where: { companyId: user.companyId, resumeKey: key },
      });
      if (cand) return;
    }

    throw new ForbiddenException('You are not authorized to access or download this document.');
  }

  @Get('signed-url')
  @RequirePermissions('documents.download')
  async signedUrl(@CurrentUser() user: AuthUser, @Query('key') key: string) {
    await this.assertFileAccess(user, key);
    await this.audit.log({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      action: 'DOCUMENT_ACCESS',
      entity: 'StorageObject',
      entityId: key.slice(0, 120),
    });
    const url = await this.storage.getSignedDownloadUrl(key);
    return { url, expiresInSeconds: 900 };
  }

  @Get('local')
  @RequirePermissions('documents.download')
  async getLocal(@CurrentUser() user: AuthUser, @Query('key') key: string, @Res() res: Response) {
    await this.assertFileAccess(user, key);
    const data = this.storage.readLocalFile(key);
    if (!data) throw new NotFoundException('File not found');
    await this.audit.log({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      action: 'DOCUMENT_DOWNLOAD',
      entity: 'StorageObject',
      entityId: key.slice(0, 120),
    });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(data);
  }
}
