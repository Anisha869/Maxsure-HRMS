import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApprovalStatus, AttendanceStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RoleCode } from '../../common/constants/rbac.constants';
import { assertNotSelfApproval, buildOwnedRecordScopeWhere, hasPerm } from '../../common/helpers/rbac-scope.helper';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

function startOfDayUtc(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function toDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function isWeekendUtc(d: Date): boolean {
  const day = d.getUTCDay();
  return day === 0 || day === 6;
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private isHrOrAdmin(actor: AuthUser) {
    return actor.approvalLevel >= 2 && hasPerm(actor, 'leave.requests.approve');
  }

  async getToday(actor: AuthUser) {
    if (!actor.employeeId) return null;
    const today = startOfDayUtc();
    return this.prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId: actor.employeeId, date: today } },
    });
  }

  async checkIn(
    actor: AuthUser,
    payload: {
      workMode?: string;
      latitude?: number;
      longitude?: number;
      accuracy?: number;
      locationLabel?: string;
    } = {},
  ) {
    if (!actor.employeeId) throw new BadRequestException('No employee profile linked to your account');
    const workMode = payload.workMode || 'OFFICE';
    const emp = await this.prisma.employee.findUnique({
      where: { id: actor.employeeId },
      include: { shift: true },
    });
    const now = new Date();
    const today = startOfDayUtc(now);

    const existing = await this.prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId: actor.employeeId, date: today } },
    });
    if (existing?.checkIn) return existing;

    // Simple late check against shift start time (default 09:30)
    const [shiftH, shiftM] = (emp?.shift?.startTime || '09:30').split(':').map(Number);
    const grace = emp?.shift?.graceMinutes ?? 15;
    const shiftStart = new Date(now);
    shiftStart.setHours(shiftH, shiftM + grace, 0, 0);
    const lateMinutes = now > shiftStart ? Math.round((now.getTime() - shiftStart.getTime()) / 60000) : 0;

    const status: AttendanceStatus =
      workMode === 'REMOTE' ? 'WORK_FROM_HOME' : lateMinutes > 0 ? 'LATE' : 'PRESENT';

    const hasGeo =
      typeof payload.latitude === 'number' &&
      typeof payload.longitude === 'number' &&
      !Number.isNaN(payload.latitude) &&
      !Number.isNaN(payload.longitude);
    const checkInLocation =
      payload.locationLabel ||
      (hasGeo ? `${payload.latitude!.toFixed(5)}, ${payload.longitude!.toFixed(5)}` : 'Location not shared');

    return this.prisma.attendance.upsert({
      where: { employeeId_date: { employeeId: actor.employeeId, date: today } },
      update: {
        checkIn: now,
        checkInLat: hasGeo ? payload.latitude : undefined,
        checkInLng: hasGeo ? payload.longitude : undefined,
        checkInAccuracy: hasGeo && typeof payload.accuracy === 'number' ? payload.accuracy : undefined,
        checkInLocation,
        lateMinutes,
        status,
        workMode,
        isAnomaly: lateMinutes > 60,
        anomalyReason: lateMinutes > 60 ? `Late by ${lateMinutes} mins` : null,
      },
      create: {
        companyId: actor.companyId,
        employeeId: actor.employeeId,
        date: today,
        checkIn: now,
        checkInLat: hasGeo ? payload.latitude : null,
        checkInLng: hasGeo ? payload.longitude : null,
        checkInAccuracy: hasGeo && typeof payload.accuracy === 'number' ? payload.accuracy : null,
        checkInLocation,
        lateMinutes,
        status,
        workMode,
        isAnomaly: lateMinutes > 60,
        anomalyReason: lateMinutes > 60 ? `Late by ${lateMinutes} mins` : null,
      },
    });
  }

  async checkOut(
    actor: AuthUser,
    payload: { latitude?: number; longitude?: number; locationLabel?: string } = {},
  ) {
    if (!actor.employeeId) throw new BadRequestException('No employee profile linked to your account');
    const now = new Date();
    const today = startOfDayUtc(now);
    const rec = await this.prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId: actor.employeeId, date: today } },
      include: { employee: { include: { shift: true } } },
    });
    if (!rec || !rec.checkIn) throw new BadRequestException('Please check in before checking out');

    const workHours = Number(((now.getTime() - rec.checkIn.getTime()) / 3600000).toFixed(2));
    const fullDayHours = Number(rec.employee.shift?.fullDayHours || 8);
    const overtimeHours = workHours > fullDayHours ? Number((workHours - fullDayHours).toFixed(2)) : 0;
    const status: AttendanceStatus = workHours < 4 ? 'HALF_DAY' : rec.status;
    const isAnomaly = rec.isAnomaly || workHours < 5 || overtimeHours > 4;
    const anomalyReason = workHours < 5 ? 'Short working hours (<5h)' : overtimeHours > 4 ? 'Excessive overtime (>4h)' : rec.anomalyReason;

    const hasGeo =
      typeof payload.latitude === 'number' &&
      typeof payload.longitude === 'number' &&
      !Number.isNaN(payload.latitude) &&
      !Number.isNaN(payload.longitude);
    const checkOutLocation =
      payload.locationLabel ||
      (hasGeo ? `${payload.latitude!.toFixed(5)}, ${payload.longitude!.toFixed(5)}` : 'Location not shared');

    return this.prisma.attendance.update({
      where: { id: rec.id },
      data: {
        checkOut: now,
        checkOutLat: hasGeo ? payload.latitude : null,
        checkOutLng: hasGeo ? payload.longitude : null,
        checkOutLocation,
        workHours,
        overtimeHours,
        status,
        isAnomaly,
        anomalyReason,
      },
    });
  }

  listAttendance(actor: AuthUser, filters: { employeeId?: string; month?: number; year?: number; anomaliesOnly?: boolean }) {
    const scopeWhere = buildOwnedRecordScopeWhere(actor, 'attendance.records.view');
    const where: any = { ...scopeWhere };
    if (filters.employeeId && hasPerm(actor, 'attendance.records.view')) where.employeeId = filters.employeeId;
    if (filters.anomaliesOnly) where.isAnomaly = true;
    if (filters.month && filters.year) {
      const start = new Date(Date.UTC(filters.year, filters.month - 1, 1));
      const end = new Date(Date.UTC(filters.year, filters.month, 1));
      where.date = { gte: start, lt: end };
    }

    return this.prisma.attendance.findMany({
      where,
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeCode: true, department: { select: { name: true } } },
        },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 250,
    });
  }

  private assertSuperOrHr(actor: AuthUser) {
    const allowed =
      actor.roles.includes(RoleCode.SUPER_ADMIN) ||
      actor.roles.includes(RoleCode.HR_ADMIN);
    if (!allowed) {
      throw new ForbiddenException(
        'Only Super Admin and HR Admin can view company-wide attendance calendars.',
      );
    }
  }

  /**
   * Yearly self-service attendance calendar for any employee (shows GREEN present, RED absent,
   * leave, holiday, weekend & future status for every day of the selected year).
   */
  async getYearlyEmployeeCalendar(actor: AuthUser, yearParam?: number, targetEmployeeId?: string) {
    const year = yearParam && yearParam >= 2000 && yearParam <= 2100 ? yearParam : new Date().getUTCFullYear();
    const isAdminOrHr =
      actor.roles.includes(RoleCode.SUPER_ADMIN) ||
      actor.roles.includes(RoleCode.HR_ADMIN);

    const employeeId = isAdminOrHr && targetEmployeeId ? targetEmployeeId : actor.employeeId;
    if (!employeeId) {
      return { year, employee: null, summary: { present: 0, absent: 0, leave: 0, holiday: 0, attendancePct: 0 }, days: {} };
    }

    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, companyId: actor.companyId },
      select: { id: true, firstName: true, lastName: true, employeeCode: true, joinDate: true },
    });
    if (!employee) throw new NotFoundException('Employee not found');

    const start = new Date(Date.UTC(year, 0, 1));
    const end = new Date(Date.UTC(year, 11, 31, 23, 59, 59));
    const todayKey = toDateKey(new Date());
    const joinKey = toDateKey(employee.joinDate);

    const [records, holidays, approvedLeaves] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { companyId: actor.companyId, employeeId, date: { gte: start, lte: end } },
        orderBy: { date: 'asc' },
      }),
      this.prisma.holiday.findMany({
        where: { companyId: actor.companyId, year },
      }),
      this.prisma.leaveApplication.findMany({
        where: {
          companyId: actor.companyId,
          employeeId,
          status: 'APPROVED',
          startDate: { lte: end },
          endDate: { gte: start },
        },
        include: { leaveType: { select: { name: true, code: true, isPaid: true } } },
      }),
    ]);

    const attByDate = new Map<string, any>();
    for (const r of records) attByDate.set(toDateKey(r.date), r);

    const holidayByDate = new Map<string, string>();
    for (const h of holidays) holidayByDate.set(toDateKey(h.date), h.name);

    const leaveByDate = new Map<string, string>();
    for (const l of approvedLeaves) {
      const cur = new Date(Date.UTC(l.startDate.getUTCFullYear(), l.startDate.getUTCMonth(), l.startDate.getUTCDate()));
      const last = new Date(Date.UTC(l.endDate.getUTCFullYear(), l.endDate.getUTCMonth(), l.endDate.getUTCDate()));
      while (cur <= last) {
        if (cur.getUTCFullYear() === year) {
          leaveByDate.set(toDateKey(cur), `${l.leaveType.name} (${l.leaveType.code})`);
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }

    const days: Record<string, any> = {};
    let present = 0;
    let absent = 0;
    let leave = 0;
    let holiday = 0;

    const cursor = new Date(Date.UTC(year, 0, 1));
    while (cursor.getUTCFullYear() === year) {
      const key = toDateKey(cursor);
      const att = attByDate.get(key);
      const holName = holidayByDate.get(key);
      const leaveName = leaveByDate.get(key);

      if (att) {
        if (['PRESENT', 'WORK_FROM_HOME', 'LATE', 'HALF_DAY'].includes(att.status)) {
          present++;
          days[key] = {
            status: 'PRESENT',
            rawStatus: att.status,
            checkIn: att.checkIn,
            checkOut: att.checkOut,
            workHours: Number(att.workHours),
            lateMinutes: att.lateMinutes,
            workMode: att.workMode,
            checkInLat: att.checkInLat ? Number(att.checkInLat) : null,
            checkInLng: att.checkInLng ? Number(att.checkInLng) : null,
            checkInLocation: att.checkInLocation,
          };
        } else if (att.status === 'ABSENT') {
          absent++;
          days[key] = { status: 'ABSENT', rawStatus: 'ABSENT' };
        } else if (att.status === 'ON_LEAVE') {
          leave++;
          days[key] = { status: 'ON_LEAVE', rawStatus: 'ON_LEAVE', note: leaveName || 'On Leave' };
        } else if (att.status === 'HOLIDAY') {
          holiday++;
          days[key] = { status: 'HOLIDAY', rawStatus: 'HOLIDAY', note: holName || 'Holiday' };
        } else {
          days[key] = { status: 'WEEK_OFF', rawStatus: att.status };
        }
      } else if (holName) {
        holiday++;
        days[key] = { status: 'HOLIDAY', rawStatus: 'HOLIDAY', note: holName };
      } else if (leaveName) {
        leave++;
        days[key] = { status: 'ON_LEAVE', rawStatus: 'ON_LEAVE', note: leaveName };
      } else if (isWeekendUtc(cursor)) {
        days[key] = { status: 'WEEK_OFF', rawStatus: 'WEEK_OFF' };
      } else if (key > todayKey) {
        days[key] = { status: 'FUTURE', rawStatus: 'FUTURE' };
      } else if (key < joinKey) {
        days[key] = { status: 'BEFORE_JOIN', rawStatus: 'BEFORE_JOIN' };
      } else {
        absent++;
        days[key] = { status: 'ABSENT', rawStatus: 'ABSENT', note: 'No check-in recorded' };
      }

      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    const totalWorkingElapsed = present + absent;
    const attendancePct = totalWorkingElapsed > 0 ? Math.round((present / totalWorkingElapsed) * 100) : 0;

    return {
      year,
      employee,
      summary: { present, absent, leave, holiday, attendancePct },
      days,
    };
  }

  /**
   * Company-wide monthly calendar summary for Super Admin & HR Admin ONLY.
   * Returns present/absent/leave counts for every day of the month.
   */
  async getAdminMonthlyCalendar(actor: AuthUser, monthParam: number, yearParam: number) {
    this.assertSuperOrHr(actor);
    const now = new Date();
    const year = yearParam >= 2000 && yearParam <= 2100 ? yearParam : now.getUTCFullYear();
    const month = monthParam >= 1 && monthParam <= 12 ? monthParam : now.getUTCMonth() + 1;
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 0, 23, 59, 59));
    const todayKey = toDateKey(now);

    const [employees, records, holidays, approvedLeaves] = await Promise.all([
      this.prisma.employee.findMany({
        where: {
          companyId: actor.companyId,
          status: { in: ['ACTIVE', 'PROBATION', 'ON_NOTICE', 'ON_LEAVE'] },
        },
        select: { id: true, joinDate: true },
      }),
      this.prisma.attendance.findMany({
        where: { companyId: actor.companyId, date: { gte: start, lte: end } },
        select: { employeeId: true, date: true, status: true },
      }),
      this.prisma.holiday.findMany({
        where: { companyId: actor.companyId, date: { gte: start, lte: end } },
      }),
      this.prisma.leaveApplication.findMany({
        where: {
          companyId: actor.companyId,
          status: 'APPROVED',
          startDate: { lte: end },
          endDate: { gte: start },
        },
        select: { employeeId: true, startDate: true, endDate: true },
      }),
    ]);

    const holidayMap = new Map<string, string>();
    for (const h of holidays) holidayMap.set(toDateKey(h.date), h.name);

    const attMap = new Map<string, Map<string, string>>();
    for (const r of records) {
      const k = toDateKey(r.date);
      if (!attMap.has(k)) attMap.set(k, new Map());
      attMap.get(k)!.set(r.employeeId, r.status);
    }

    const leaveMap = new Map<string, Set<string>>();
    for (const l of approvedLeaves) {
      const cur = new Date(Date.UTC(l.startDate.getUTCFullYear(), l.startDate.getUTCMonth(), l.startDate.getUTCDate()));
      const last = new Date(Date.UTC(l.endDate.getUTCFullYear(), l.endDate.getUTCMonth(), l.endDate.getUTCDate()));
      while (cur <= last) {
        const k = toDateKey(cur);
        if (!leaveMap.has(k)) leaveMap.set(k, new Set());
        leaveMap.get(k)!.add(l.employeeId);
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }

    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const days: Record<string, { present: number; absent: number; leave: number; holiday: string | null; isWeekend: boolean; isFuture: boolean; total: number }> = {};

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(Date.UTC(year, month - 1, day));
      const key = toDateKey(d);
      const isWeekend = isWeekendUtc(d);
      const holidayName = holidayMap.get(key) || null;
      const isFuture = key > todayKey;
      const dayAtt = attMap.get(key) || new Map();
      const dayLeaves = leaveMap.get(key) || new Set();

      let present = 0;
      let absent = 0;
      let leave = 0;
      let total = 0;

      for (const emp of employees) {
        if (key < toDateKey(emp.joinDate)) continue;
        total++;
        const st = dayAtt.get(emp.id);
        if (st && ['PRESENT', 'WORK_FROM_HOME', 'LATE', 'HALF_DAY'].includes(st)) {
          present++;
        } else if (st === 'ABSENT') {
          absent++;
        } else if (st === 'ON_LEAVE' || dayLeaves.has(emp.id)) {
          leave++;
        } else if (!isWeekend && !holidayName && !isFuture) {
          absent++;
        }
      }

      days[key] = { present, absent, leave, holiday: holidayName, isWeekend, isFuture, total };
    }

    return {
      month,
      year,
      totalEmployees: employees.length,
      days,
    };
  }

  /**
   * Detailed all-employees attendance breakdown for ONE specific date (Super Admin & HR Admin ONLY).
   */
  async getAdminDayAttendance(actor: AuthUser, dateStr: string) {
    this.assertSuperOrHr(actor);
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      throw new BadRequestException('Please provide date in YYYY-MM-DD format');
    }
    const targetDate = new Date(`${dateStr}T00:00:00.000Z`);
    const todayKey = toDateKey(new Date());
    const isWeekend = isWeekendUtc(targetDate);
    const isFuture = dateStr > todayKey;

    const [employees, records, holiday, approvedLeaves] = await Promise.all([
      this.prisma.employee.findMany({
        where: {
          companyId: actor.companyId,
          status: { in: ['ACTIVE', 'PROBATION', 'ON_NOTICE', 'ON_LEAVE'] },
        },
        include: {
          department: { select: { name: true } },
          designation: { select: { title: true } },
          branch: { select: { name: true } },
        },
        orderBy: { employeeCode: 'asc' },
      }),
      this.prisma.attendance.findMany({
        where: { companyId: actor.companyId, date: targetDate },
      }),
      this.prisma.holiday.findFirst({
        where: { companyId: actor.companyId, date: targetDate },
      }),
      this.prisma.leaveApplication.findMany({
        where: {
          companyId: actor.companyId,
          status: 'APPROVED',
          startDate: { lte: targetDate },
          endDate: { gte: targetDate },
        },
        include: { leaveType: { select: { name: true, code: true } } },
      }),
    ]);

    const attByEmp = new Map(records.map((r) => [r.employeeId, r]));
    const leaveByEmp = new Map(approvedLeaves.map((l) => [l.employeeId, l]));

    const rows = employees.map((emp) => {
      const att = attByEmp.get(emp.id);
      const lv = leaveByEmp.get(emp.id);
      const beforeJoin = dateStr < toDateKey(emp.joinDate);

      let displayStatus = 'ABSENT';
      if (att) displayStatus = att.status;
      else if (holiday) displayStatus = 'HOLIDAY';
      else if (lv) displayStatus = 'ON_LEAVE';
      else if (isWeekend) displayStatus = 'WEEK_OFF';
      else if (beforeJoin) displayStatus = 'BEFORE_JOIN';
      else if (isFuture) displayStatus = 'UPCOMING';

      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        name: `${emp.firstName} ${emp.lastName}`,
        email: emp.workEmail,
        department: emp.department?.name || 'General',
        designation: emp.designation?.title || '—',
        branch: emp.branch?.name || '—',
        status: displayStatus,
        isPresent: ['PRESENT', 'WORK_FROM_HOME', 'LATE', 'HALF_DAY'].includes(displayStatus),
        workMode: att?.workMode || null,
        checkIn: att?.checkIn || null,
        checkOut: att?.checkOut || null,
        workHours: att ? Number(att.workHours) : 0,
        lateMinutes: att?.lateMinutes || 0,
        checkInLat: att?.checkInLat ? Number(att.checkInLat) : null,
        checkInLng: att?.checkInLng ? Number(att.checkInLng) : null,
        checkInLocation: att?.checkInLocation || null,
        note: lv ? `${lv.leaveType.name} (${lv.leaveType.code})` : holiday ? holiday.name : att?.anomalyReason || null,
      };
    });

    const summary = {
      total: rows.length,
      present: rows.filter((r) => r.isPresent).length,
      absent: rows.filter((r) => r.status === 'ABSENT').length,
      onLeave: rows.filter((r) => r.status === 'ON_LEAVE').length,
      holiday: holiday?.name || null,
      isWeekend,
    };

    return { date: dateStr, summary, rows };
  }

  listShifts(companyId: string) {
    return this.prisma.shift.findMany({ where: { companyId }, orderBy: { isDefault: 'desc' } });
  }

  createShift(companyId: string, data: any) {
    return this.prisma.shift.create({
      data: {
        companyId,
        name: data.name,
        code: data.code,
        startTime: data.startTime || '09:30',
        endTime: data.endTime || '18:30',
        graceMinutes: Number(data.graceMinutes || 15),
        fullDayHours: Number(data.fullDayHours || 8),
        halfDayHours: Number(data.halfDayHours || 4),
        isDefault: Boolean(data.isDefault),
      },
    });
  }

  listHolidays(companyId: string, year?: number) {
    return this.prisma.holiday.findMany({
      where: { companyId, ...(year ? { year } : {}) },
      orderBy: { date: 'asc' },
    });
  }

  createHoliday(companyId: string, data: any) {
    const dt = new Date(data.date);
    return this.prisma.holiday.create({
      data: {
        companyId,
        name: data.name,
        date: dt,
        type: data.type || 'PUBLIC',
        year: dt.getUTCFullYear(),
      },
    });
  }

  listCorrections(actor: AuthUser) {
    return this.prisma.attendanceCorrection.findMany({
      where: buildOwnedRecordScopeWhere(actor, 'attendance.records.view'),
      include: { employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  createCorrection(actor: AuthUser, data: any) {
    const employeeId = data.employeeId || actor.employeeId;
    if (!employeeId) throw new BadRequestException('Employee ID is required');
    return this.prisma.attendanceCorrection.create({
      data: {
        companyId: actor.companyId,
        employeeId,
        date: new Date(data.date),
        requestedCheckIn: data.requestedCheckIn ? new Date(data.requestedCheckIn) : null,
        requestedCheckOut: data.requestedCheckOut ? new Date(data.requestedCheckOut) : null,
        reason: data.reason,
        status: 'PENDING',
      },
    });
  }

  async reviewCorrection(actor: AuthUser, id: string, status: ApprovalStatus, reviewerNotes?: string) {
    const corr = await this.prisma.attendanceCorrection.findFirst({
      where: { id, companyId: actor.companyId },
    });
    if (!corr) throw new NotFoundException('Correction request not found');
    assertNotSelfApproval(actor, corr.employeeId, null, 'attendance correction');

    const updated = await this.prisma.attendanceCorrection.update({
      where: { id },
      data: { status, reviewerNotes, reviewedBy: actor.fullName, reviewedAt: new Date() },
    });

    if (status === 'APPROVED') {
      const dateKey = startOfDayUtc(corr.date);
      await this.prisma.attendance.upsert({
        where: { employeeId_date: { employeeId: corr.employeeId, date: dateKey } },
        update: {
          checkIn: corr.requestedCheckIn ?? undefined,
          checkOut: corr.requestedCheckOut ?? undefined,
          status: 'PRESENT',
          isAnomaly: false,
          anomalyReason: null,
          notes: 'Regularized via correction approval',
        },
        create: {
          companyId: actor.companyId,
          employeeId: corr.employeeId,
          date: dateKey,
          checkIn: corr.requestedCheckIn,
          checkOut: corr.requestedCheckOut,
          workHours: 8,
          status: 'PRESENT',
          notes: 'Regularized via correction approval',
        },
      });
    }
    return updated;
  }

  // ---- LEAVE MANAGEMENT ----
  listLeaveTypes(companyId: string) {
    return this.prisma.leaveType.findMany({ where: { companyId }, orderBy: { code: 'asc' } });
  }

  createLeaveType(companyId: string, data: any) {
    return this.prisma.leaveType.create({
      data: {
        companyId,
        name: data.name,
        code: data.code.toUpperCase(),
        annualQuota: Number(data.annualQuota || 12),
        isPaid: data.isPaid !== false,
        carryForwardMax: Number(data.carryForwardMax || 0),
        isEncashable: Boolean(data.isEncashable),
        requiresDocument: Boolean(data.requiresDocument),
      },
    });
  }

  listLeaveBalances(actor: AuthUser, employeeId?: string, year?: number) {
    const targetYear = year || new Date().getFullYear();
    const scopeWhere = buildOwnedRecordScopeWhere(actor, 'leave.requests.view');
    return this.prisma.leaveBalance.findMany({
      where: {
        ...scopeWhere,
        year: targetYear,
        ...(employeeId && hasPerm(actor, 'leave.requests.view') ? { employeeId } : {}),
      },
      include: {
        leaveType: true,
        employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
      },
      orderBy: [{ employeeId: 'asc' }, { leaveType: { code: 'asc' } }],
    });
  }

  listLeaveApplications(actor: AuthUser, status?: string) {
    const scopeWhere = buildOwnedRecordScopeWhere(actor, 'leave.requests.view');
    return this.prisma.leaveApplication.findMany({
      where: {
        ...scopeWhere,
        ...(status ? { status: status as ApprovalStatus } : {}),
      },
      include: {
        leaveType: true,
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeCode: true, department: { select: { name: true } } },
        },
        approvals: { orderBy: { actedAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async applyLeave(actor: AuthUser, data: any) {
    const employeeId = data.employeeId || actor.employeeId;
    if (!employeeId) throw new BadRequestException('Employee profile required');

    const startDate = new Date(data.startDate);
    const endDate = new Date(data.endDate || data.startDate);
    const diffDays = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1);
    const days = data.isHalfDay ? 0.5 : diffDays;
    const year = startDate.getUTCFullYear();

    const leaveType = await this.prisma.leaveType.findFirst({
      where: { id: data.leaveTypeId, companyId: actor.companyId },
    });
    if (!leaveType) throw new NotFoundException('Leave type not found');

    // Ensure balance exists and check available days for paid leaves
    const balance = await this.prisma.leaveBalance.findUnique({
      where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId: leaveType.id, year } },
    });
    if (balance && leaveType.isPaid) {
      const available =
        Number(balance.allocated) + Number(balance.carriedOver) - Number(balance.used) - Number(balance.pending);
      if (days > available) {
        throw new BadRequestException(`Insufficient ${leaveType.code} balance. Available: ${available} days`);
      }
      await this.prisma.leaveBalance.update({
        where: { id: balance.id },
        data: { pending: { increment: days } },
      });
    }

    return this.prisma.leaveApplication.create({
      data: {
        companyId: actor.companyId,
        employeeId,
        leaveTypeId: leaveType.id,
        startDate,
        endDate,
        days,
        isHalfDay: Boolean(data.isHalfDay),
        reason: data.reason,
        status: 'PENDING',
      },
      include: { leaveType: true },
    });
  }

  async reviewLeave(actor: AuthUser, id: string, action: 'APPROVE' | 'REJECT', comments?: string) {
    const app = await this.prisma.leaveApplication.findFirst({
      where: { id, companyId: actor.companyId },
      include: { leaveType: true },
    });
    if (!app) throw new NotFoundException('Leave application not found');
    assertNotSelfApproval(actor, app.employeeId, null, 'leave application');

    const isHr = this.isHrOrAdmin(actor);
    const nextStatus: ApprovalStatus =
      action === 'REJECT'
        ? 'REJECTED'
        : app.status === 'PENDING' && !isHr
          ? 'MANAGER_APPROVED'
          : 'APPROVED';

    await this.prisma.leaveApproval.create({
      data: {
        leaveApplicationId: id,
        level: isHr ? 2 : 1,
        approverId: actor.id,
        approverRole: actor.roles[0] || 'DEPARTMENT_MANAGER',
        status: nextStatus,
        comments,
      },
    });

    const updated = await this.prisma.leaveApplication.update({
      where: { id },
      data: { status: nextStatus },
    });

    const year = app.startDate.getUTCFullYear();
    const balance = await this.prisma.leaveBalance.findUnique({
      where: {
        employeeId_leaveTypeId_year: { employeeId: app.employeeId, leaveTypeId: app.leaveTypeId, year },
      },
    });
    if (balance && app.leaveType.isPaid) {
      if (nextStatus === 'APPROVED') {
        await this.prisma.leaveBalance.update({
          where: { id: balance.id },
          data: {
            pending: Math.max(0, Number(balance.pending) - Number(app.days)),
            used: { increment: app.days },
          },
        });
      } else if (nextStatus === 'REJECTED') {
        await this.prisma.leaveBalance.update({
          where: { id: balance.id },
          data: { pending: Math.max(0, Number(balance.pending) - Number(app.days)) },
        });
      }
    }

    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: `LEAVE_${nextStatus}`, entity: 'LeaveApplication', entityId: id,
    });
    return updated;
  }
}

@ApiTags('Attendance & Leave')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly service: AttendanceService) {}

  @Get('today')
  getToday(@CurrentUser() user: AuthUser) {
    return this.service.getToday(user);
  }

  @Post('check-in')
  checkIn(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      workMode?: string;
      latitude?: number;
      longitude?: number;
      accuracy?: number;
      locationLabel?: string;
    },
  ) {
    return this.service.checkIn(user, body);
  }

  @Post('check-out')
  checkOut(
    @CurrentUser() user: AuthUser,
    @Body() body: { latitude?: number; longitude?: number; locationLabel?: string },
  ) {
    return this.service.checkOut(user, body);
  }

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('employeeId') employeeId?: string,
    @Query('month') month?: string,
    @Query('year') year?: string,
    @Query('anomaliesOnly') anomaliesOnly?: string,
  ) {
    return this.service.listAttendance(user, {
      employeeId,
      month: month ? Number(month) : undefined,
      year: year ? Number(year) : undefined,
      anomaliesOnly: anomaliesOnly === 'true',
    });
  }

  @Get('calendar/year')
  yearlyCalendar(
    @CurrentUser() user: AuthUser,
    @Query('year') year?: string,
    @Query('employeeId') employeeId?: string,
  ) {
    return this.service.getYearlyEmployeeCalendar(
      user,
      year ? Number(year) : undefined,
      employeeId,
    );
  }

  @Get('calendar/admin')
  adminMonthlyCalendar(
    @CurrentUser() user: AuthUser,
    @Query('month') month?: string,
    @Query('year') year?: string,
  ) {
    return this.service.getAdminMonthlyCalendar(
      user,
      month ? Number(month) : 0,
      year ? Number(year) : 0,
    );
  }

  @Get('calendar/day')
  adminDayAttendance(
    @CurrentUser() user: AuthUser,
    @Query('date') date: string,
  ) {
    return this.service.getAdminDayAttendance(user, date);
  }

  @Get('shifts')
  listShifts(@CurrentUser() user: AuthUser) {
    return this.service.listShifts(user.companyId);
  }

  @Post('shifts')
  @RequirePermissions('attendance.config.manage')
  createShift(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createShift(user.companyId, body);
  }

  @Get('holidays')
  listHolidays(@CurrentUser() user: AuthUser, @Query('year') year?: string) {
    return this.service.listHolidays(user.companyId, year ? Number(year) : undefined);
  }

  @Post('holidays')
  @RequirePermissions('attendance.config.manage')
  createHoliday(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createHoliday(user.companyId, body);
  }

  @Get('corrections')
  @RequireAnyPermission('attendance.self.use', 'attendance.records.view')
  listCorrections(@CurrentUser() user: AuthUser) {
    return this.service.listCorrections(user);
  }

  @Post('corrections')
  @RequirePermissions('attendance.self.use')
  createCorrection(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createCorrection(user, body);
  }

  @Patch('corrections/:id/review')
  @RequirePermissions('attendance.corrections.approve')
  reviewCorrection(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: ApprovalStatus; reviewerNotes?: string },
  ) {
    return this.service.reviewCorrection(user, id, body.status, body.reviewerNotes);
  }
}

@ApiTags('Leave Management')
@ApiBearerAuth()
@Controller('leave')
export class LeaveController {
  constructor(private readonly service: AttendanceService) {}

  @Get('types')
  listTypes(@CurrentUser() user: AuthUser) {
    return this.service.listLeaveTypes(user.companyId);
  }

  @Post('types')
  @RequirePermissions('attendance.config.manage')
  createType(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createLeaveType(user.companyId, body);
  }

  @Get('balances')
  @RequireAnyPermission('leave.self.apply', 'leave.requests.view')
  listBalances(
    @CurrentUser() user: AuthUser,
    @Query('employeeId') employeeId?: string,
    @Query('year') year?: string,
  ) {
    return this.service.listLeaveBalances(user, employeeId, year ? Number(year) : undefined);
  }

  @Get('applications')
  @RequireAnyPermission('leave.self.apply', 'leave.requests.view')
  listApplications(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    return this.service.listLeaveApplications(user, status);
  }

  @Post('applications')
  @RequirePermissions('leave.self.apply')
  apply(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.applyLeave(user, body);
  }

  @Patch('applications/:id/review')
  @RequirePermissions('leave.requests.approve')
  review(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { action: 'APPROVE' | 'REJECT'; comments?: string },
  ) {
    return this.service.reviewLeave(user, id, body.action, body.comments);
  }
}

@Module({
  controllers: [AttendanceController, LeaveController],
  providers: [AttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
