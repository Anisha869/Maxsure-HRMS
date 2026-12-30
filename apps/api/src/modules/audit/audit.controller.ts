import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions('audit.logs.view')
  findAll(
    @CurrentUser() user: AuthUser,
    @Query('entity') entity?: string,
    @Query('action') action?: string,
    @Query('limit') limit?: string,
  ) {
    return this.auditService.findAll(user.companyId, {
      entity,
      action,
      limit: limit ? Number(limit) : undefined,
    });
  }
}
