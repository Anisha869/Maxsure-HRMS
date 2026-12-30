import { Body, Controller, Get, Headers, Ip, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { CreateUserDto, LoginDto, RefreshTokenDto, RegisterDto, UpdateUserRolesDto } from './dto/auth.dto';
import { CurrentUser, Public, RequireAnyPermission, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthRateLimitGuard } from '../../common/guards/auth-rate-limit.guard';
import { AuthUser } from '../../common/types/auth-user.interface';

@ApiTags('Authentication & RBAC')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @UseGuards(AuthRateLimitGuard)
  @Post('login')
  login(
    @Body() dto: LoginDto,
    @Headers('user-agent') userAgent?: string,
    @Ip() ip?: string,
  ) {
    return this.authService.login(dto, userAgent, ip);
  }

  @Public()
  @UseGuards(AuthRateLimitGuard)
  @Post('register')
  register(
    @Body() dto: RegisterDto,
    @Headers('user-agent') userAgent?: string,
    @Ip() ip?: string,
  ) {
    return this.authService.register(dto, userAgent, ip);
  }

  @Public()
  @Get('signup-roles')
  getSignupRoles() {
    return this.authService.getSignupRoles();
  }

  @Public()
  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto, @Headers('user-agent') userAgent?: string) {
    return this.authService.refresh(dto.refreshToken, userAgent);
  }

  @ApiBearerAuth()
  @Post('logout')
  logout(@CurrentUser() user: AuthUser, @Body() body: { refreshToken?: string }) {
    return this.authService.logout(user.id, body?.refreshToken);
  }

  @ApiBearerAuth()
  @Get('me')
  getMe(@CurrentUser() user: AuthUser) {
    return this.authService.getMe(user.id);
  }

  @ApiBearerAuth()
  @Get('roles')
  @RequirePermissions('rbac.roles.view')
  listRoles() {
    return this.authService.listRoles();
  }

  @ApiBearerAuth()
  @Get('users')
  @RequireAnyPermission('rbac.users.view', 'employees.profile.create')
  listUsers(@CurrentUser() user: AuthUser) {
    return this.authService.listUsers(user.companyId);
  }

  @ApiBearerAuth()
  @Patch('users/:id/approval')
  @RequireAnyPermission('rbac.users.manage', 'employees.profile.create')
  approveUser(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { action: 'APPROVE' | 'REJECT' },
  ) {
    return this.authService.approveOrRejectUser(user, id, body.action || 'APPROVE');
  }

  @ApiBearerAuth()
  @Post('users')
  @RequirePermissions('rbac.users.manage')
  createUser(@CurrentUser() user: AuthUser, @Body() dto: CreateUserDto) {
    return this.authService.createUser(user, dto);
  }

  @ApiBearerAuth()
  @Patch('users/:id/roles')
  @RequirePermissions('rbac.users.manage')
  updateUserRoles(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserRolesDto,
  ) {
    return this.authService.updateUserRoles(user, id, dto.roles);
  }
}
