import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database, DatabaseTransaction } from '../../db/index.js';
import {
  staffRoleAudit,
  staffRoleCapabilities,
  staffRoleLayouts,
  staffRolePrograms,
  staffRoles,
  userStaffRoles,
  users,
} from '../../db/schema.js';
import {
  CAPABILITY_CATALOG,
  getDefaultNavigationOrder,
  getRoleNavigation,
  isCapabilityKey,
} from './authorization.constants.js';
import type {
  CreateStaffRoleDto,
  SetStaffRoleAssignmentsDto,
  UpdateStaffRoleDto,
  UpdateStaffRoleLayoutDto,
} from './staff-roles.dto.js';

type Actor = { id: string; role: string };
type RoleStatus = 'draft' | 'active' | 'retired';
type ProgramScope = 'all' | 'selected';

function databaseErrorCode(error: unknown): string | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return undefined;
}

function normalizeRoleName(name: string): string {
  const normalized = name.trim();
  if (
    normalized.length < 2 ||
    normalized.length > 50 ||
    /^(admin|reviewee)$/i.test(normalized) ||
    !/^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(normalized)
  ) {
    throw new BadRequestException('Invalid Staff Role name');
  }
  return normalized;
}

function validateProgramScope(
  programScope: ProgramScope,
  programIds: string[],
): string[] {
  if (
    (programScope === 'all' && programIds.length > 0) ||
    (programScope === 'selected' && programIds.length === 0)
  ) {
    throw new BadRequestException(
      'Choose All Programs or at least one selected Program',
    );
  }
  return programIds;
}

@Injectable()
export class StaffRolesService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database | null) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  private assertAdmin(actor: Actor): void {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only Admin may manage Staff Roles');
    }
  }

  private async lockRole(
    tx: DatabaseTransaction,
    roleId: string,
  ): Promise<typeof staffRoles.$inferSelect> {
    const [role] = await tx
      .select()
      .from(staffRoles)
      .where(eq(staffRoles.id, roleId))
      .for('update');
    if (!role) throw new NotFoundException('Staff Role not found');
    return role;
  }

  private async roleCapabilities(
    tx: DatabaseTransaction,
    roleIds: string[],
  ): Promise<Map<string, Set<string>>> {
    const result = new Map<string, Set<string>>();
    for (const roleId of roleIds) result.set(roleId, new Set<string>());
    if (roleIds.length === 0) return result;

    const rows = await tx
      .select({
        roleId: staffRoleCapabilities.staffRoleId,
        key: staffRoleCapabilities.capabilityKey,
      })
      .from(staffRoleCapabilities)
      .where(inArray(staffRoleCapabilities.staffRoleId, roleIds));
    for (const row of rows) result.get(row.roleId)?.add(row.key);
    return result;
  }

  private async writeAudit(
    tx: DatabaseTransaction,
    actor: Actor,
    action: string,
    staffRoleId: string | null,
    targetUserId: string | null,
    beforeJson: Record<string, unknown> | null,
    afterJson: Record<string, unknown> | null,
  ): Promise<void> {
    await tx.insert(staffRoleAudit).values({
      actorUserId: actor.id,
      staffRoleId,
      targetUserId,
      action,
      beforeJson,
      afterJson,
    });
  }

  private toRoleDto(
    role: typeof staffRoles.$inferSelect,
    capabilities: string[],
    programIds: string[],
    navigationOrder: string[],
    assignedUserCount: number,
  ) {
    const defaultOrder = getDefaultNavigationOrder(capabilities);
    const requestedOrder = new Map(
      navigationOrder.map((href, index) => [href, index]),
    );
    const orderedNavigation = getRoleNavigation(capabilities).sort(
      (left, right) =>
        (requestedOrder.get(left.href) ?? Number.MAX_SAFE_INTEGER) -
        (requestedOrder.get(right.href) ?? Number.MAX_SAFE_INTEGER),
    );

    return {
      id: role.id,
      name: role.name,
      description: role.description,
      programScope: role.programScope as ProgramScope,
      programIds,
      status: role.status as RoleStatus,
      capabilities,
      navigationOrder:
        navigationOrder.length === 0
          ? defaultOrder
          : orderedNavigation.map((item) => item.href),
      assignedUserCount,
      createdAt: role.createdAt.toISOString(),
      updatedAt: role.updatedAt.toISOString(),
    };
  }

  async listRoles() {
    const db = this.requireDb();
    const roles = await db
      .select()
      .from(staffRoles)
      .orderBy(asc(staffRoles.name));
    if (roles.length === 0) return [];
    const roleIds = roles.map((role) => role.id);
    const [capabilityRows, layoutRows, assignmentRows, programRows] =
      await Promise.all([
        db
          .select({
            roleId: staffRoleCapabilities.staffRoleId,
            key: staffRoleCapabilities.capabilityKey,
          })
          .from(staffRoleCapabilities)
          .where(inArray(staffRoleCapabilities.staffRoleId, roleIds)),
        db
          .select({
            roleId: staffRoleLayouts.staffRoleId,
            navigationOrder: staffRoleLayouts.navigationOrder,
          })
          .from(staffRoleLayouts)
          .where(inArray(staffRoleLayouts.staffRoleId, roleIds)),
        db
          .select({ roleId: userStaffRoles.staffRoleId })
          .from(userStaffRoles)
          .where(inArray(userStaffRoles.staffRoleId, roleIds)),
        db
          .select({
            roleId: staffRolePrograms.staffRoleId,
            programId: staffRolePrograms.programId,
          })
          .from(staffRolePrograms)
          .where(inArray(staffRolePrograms.staffRoleId, roleIds)),
      ]);

    const capabilitiesByRole = new Map<string, string[]>();
    for (const role of roles) capabilitiesByRole.set(role.id, []);
    for (const row of capabilityRows) {
      capabilitiesByRole.get(row.roleId)?.push(row.key);
    }
    const layoutByRole = new Map(
      layoutRows.map((row) => [row.roleId, row.navigationOrder]),
    );
    const assignmentCountByRole = new Map<string, number>();
    for (const row of assignmentRows) {
      assignmentCountByRole.set(
        row.roleId,
        (assignmentCountByRole.get(row.roleId) ?? 0) + 1,
      );
    }
    const programsByRole = new Map<string, string[]>();
    for (const role of roles) programsByRole.set(role.id, []);
    for (const row of programRows) {
      programsByRole.get(row.roleId)?.push(row.programId);
    }

    return roles.map((role) =>
      this.toRoleDto(
        role,
        capabilitiesByRole.get(role.id) ?? [],
        programsByRole.get(role.id) ?? [],
        layoutByRole.get(role.id) ?? [],
        assignmentCountByRole.get(role.id) ?? 0,
      ),
    );
  }

  async listCapabilities() {
    return CAPABILITY_CATALOG;
  }

  async createRole(actor: Actor, input: CreateStaffRoleDto) {
    this.assertAdmin(actor);
    const name = normalizeRoleName(input.name);
    const programIds = validateProgramScope(
      input.programScope,
      input.programIds,
    );
    let roleId: string;
    try {
      roleId = await this.requireDb().transaction(async (tx) => {
        const [role] = await tx
          .insert(staffRoles)
          .values({
            name,
            description: input.description?.trim() || null,
            programScope: input.programScope,
            createdByUserId: actor.id,
            updatedByUserId: actor.id,
          })
          .returning();
        if (programIds.length > 0) {
          await tx.insert(staffRolePrograms).values(
            programIds.map((programId) => ({
              staffRoleId: role.id,
              programId,
            })),
          );
        }
        await tx.insert(staffRoleLayouts).values({
          staffRoleId: role.id,
          navigationOrder: [],
          updatedByUserId: actor.id,
        });
        await this.writeAudit(tx, actor, 'role.created', role.id, null, null, {
          name: role.name,
          description: role.description,
          status: role.status,
          programScope: input.programScope,
          programIds,
        });
        return role.id;
      });
    } catch (error) {
      if (databaseErrorCode(error) === '23505') {
        throw new ConflictException(
          'A Staff Role with this name already exists',
        );
      }
      if (databaseErrorCode(error) === '23503') {
        throw new BadRequestException('Select existing Programs');
      }
      throw error;
    }
    return this.getRole(roleId);
  }

  async updateRole(actor: Actor, roleId: string, input: UpdateStaffRoleDto) {
    this.assertAdmin(actor);
    const name =
      input.name === undefined ? undefined : normalizeRoleName(input.name);
    if (
      input.capabilities?.some((capability) => !isCapabilityKey(capability))
    ) {
      throw new BadRequestException('Unknown capability');
    }
    const db = this.requireDb();
    try {
      await db.transaction(async (tx) => {
        const role = await this.lockRole(tx, roleId);
        if (role.status === 'retired') {
          throw new ConflictException('Retired Staff Roles cannot be edited');
        }

        const existingCapabilities = await this.roleCapabilities(tx, [roleId]);
        const beforeCapabilities = [
          ...(existingCapabilities.get(roleId) ?? new Set<string>()),
        ];
        const existingProgramRows = await tx
          .select({ programId: staffRolePrograms.programId })
          .from(staffRolePrograms)
          .where(eq(staffRolePrograms.staffRoleId, roleId));
        const beforeProgramIds = existingProgramRows.map(
          (item) => item.programId,
        );
        const nextProgramScope =
          input.programScope ?? (role.programScope as ProgramScope);
        const nextProgramIds = validateProgramScope(
          nextProgramScope,
          input.programIds ??
            (input.programScope === 'all' ? [] : beforeProgramIds),
        );

        const updates: Partial<typeof staffRoles.$inferInsert> = {
          updatedByUserId: actor.id,
          updatedAt: new Date(),
        };
        if (name !== undefined) updates.name = name;
        if (input.description !== undefined) {
          updates.description = input.description?.trim() || null;
        }
        if (input.programScope !== undefined) {
          updates.programScope = nextProgramScope;
        }
        if (
          name !== undefined ||
          input.description !== undefined ||
          input.programScope !== undefined ||
          input.programIds !== undefined
        ) {
          await tx
            .update(staffRoles)
            .set(updates)
            .where(eq(staffRoles.id, roleId));
        }
        if (input.capabilities !== undefined) {
          await tx
            .delete(staffRoleCapabilities)
            .where(eq(staffRoleCapabilities.staffRoleId, roleId));
          if (input.capabilities.length > 0) {
            await tx.insert(staffRoleCapabilities).values(
              input.capabilities.map((capability) => ({
                staffRoleId: roleId,
                capabilityKey: capability,
                grantedByUserId: actor.id,
              })),
            );
          }
        }
        if (
          input.programScope !== undefined ||
          input.programIds !== undefined
        ) {
          await tx
            .delete(staffRolePrograms)
            .where(eq(staffRolePrograms.staffRoleId, roleId));
          if (nextProgramIds.length > 0) {
            await tx.insert(staffRolePrograms).values(
              nextProgramIds.map((programId) => ({
                staffRoleId: roleId,
                programId,
              })),
            );
          }
        }
        const afterCapabilities = input.capabilities ?? beforeCapabilities;
        await this.writeAudit(
          tx,
          actor,
          'role.updated',
          roleId,
          null,
          {
            name: role.name,
            description: role.description,
            capabilities: beforeCapabilities,
            programScope: role.programScope,
            programIds: beforeProgramIds,
          },
          {
            name: name ?? role.name,
            description:
              input.description === undefined
                ? role.description
                : input.description?.trim() || null,
            capabilities: afterCapabilities,
            programScope: nextProgramScope,
            programIds: nextProgramIds,
          },
        );
      });
    } catch (error) {
      if (databaseErrorCode(error) === '23505') {
        throw new ConflictException(
          'A Staff Role with this name already exists',
        );
      }
      if (databaseErrorCode(error) === '23503') {
        throw new BadRequestException('Select existing Programs');
      }
      throw error;
    }
    return this.getRole(roleId);
  }

  async activateRole(actor: Actor, roleId: string) {
    this.assertAdmin(actor);
    await this.requireDb().transaction(async (tx) => {
      const role = await this.lockRole(tx, roleId);
      if (role.status === 'retired') {
        throw new ConflictException('Retired Staff Roles cannot be activated');
      }
      const roleCapabilities = await this.roleCapabilities(tx, [roleId]);
      const capabilities = [...(roleCapabilities.get(roleId) ?? new Set())];
      if (capabilities.length === 0) {
        throw new BadRequestException(
          'A Staff Role must have at least one capability before activation',
        );
      }
      if (capabilities.some((capability) => !isCapabilityKey(capability))) {
        throw new BadRequestException(
          'Staff Role contains an unknown capability',
        );
      }
      if (role.programScope === 'selected') {
        const [program] = await tx
          .select({ programId: staffRolePrograms.programId })
          .from(staffRolePrograms)
          .where(eq(staffRolePrograms.staffRoleId, roleId))
          .limit(1);
        if (!program) {
          throw new BadRequestException(
            'A Staff Role must include at least one Program before activation',
          );
        }
      }
      if (role.status === 'active') return;

      await tx
        .update(staffRoles)
        .set({
          status: 'active',
          activatedAt: new Date(),
          updatedAt: new Date(),
          updatedByUserId: actor.id,
        })
        .where(eq(staffRoles.id, roleId));
      await this.writeAudit(
        tx,
        actor,
        'role.activated',
        roleId,
        null,
        { status: role.status },
        { status: 'active' },
      );
    });
    return this.getRole(roleId);
  }

  async retireRole(actor: Actor, roleId: string) {
    this.assertAdmin(actor);
    await this.requireDb().transaction(async (tx) => {
      const role = await this.lockRole(tx, roleId);
      if (role.status === 'retired') {
        throw new ConflictException('Staff Role is already retired');
      }
      const assigned = await tx
        .select({ userId: userStaffRoles.userId })
        .from(userStaffRoles)
        .where(eq(userStaffRoles.staffRoleId, roleId));
      await tx
        .delete(userStaffRoles)
        .where(eq(userStaffRoles.staffRoleId, roleId));
      await tx
        .update(staffRoles)
        .set({
          status: 'retired',
          retiredAt: new Date(),
          updatedAt: new Date(),
          updatedByUserId: actor.id,
        })
        .where(eq(staffRoles.id, roleId));
      await this.writeAudit(
        tx,
        actor,
        'role.retired',
        roleId,
        null,
        {
          status: role.status,
          assignedUserIds: assigned.map((item) => item.userId),
        },
        { status: 'retired', assignedUsersRemoved: assigned.length },
      );
    });
    return this.getRole(roleId);
  }

  async updateRoleLayout(
    actor: Actor,
    roleId: string,
    input: UpdateStaffRoleLayoutDto,
  ) {
    this.assertAdmin(actor);
    await this.requireDb().transaction(async (tx) => {
      const role = await this.lockRole(tx, roleId);
      if (role.status === 'retired') {
        throw new ConflictException(
          'Retired Staff Role layouts cannot be changed',
        );
      }
      const roleCapabilities = await this.roleCapabilities(tx, [roleId]);
      const capabilities = [...(roleCapabilities.get(roleId) ?? new Set())];
      const allowedNavigation = getDefaultNavigationOrder(capabilities);
      if (
        input.navigationOrder.length !== allowedNavigation.length ||
        allowedNavigation.some((href) => !input.navigationOrder.includes(href))
      ) {
        throw new BadRequestException(
          'Navigation order must include each available portal item exactly once',
        );
      }

      const [previousLayout] = await tx
        .select({ navigationOrder: staffRoleLayouts.navigationOrder })
        .from(staffRoleLayouts)
        .where(eq(staffRoleLayouts.staffRoleId, roleId));
      const before = previousLayout?.navigationOrder ?? allowedNavigation;
      await tx
        .insert(staffRoleLayouts)
        .values({
          staffRoleId: roleId,
          navigationOrder: input.navigationOrder,
          updatedByUserId: actor.id,
        })
        .onConflictDoUpdate({
          target: staffRoleLayouts.staffRoleId,
          set: {
            navigationOrder: input.navigationOrder,
            updatedByUserId: actor.id,
            updatedAt: new Date(),
          },
        });
      await this.writeAudit(
        tx,
        actor,
        'role.layout_updated',
        roleId,
        null,
        { navigationOrder: before },
        { navigationOrder: input.navigationOrder },
      );
    });
    return this.getRole(roleId);
  }

  async setUserRoles(
    actor: Actor,
    userId: string,
    input: SetStaffRoleAssignmentsDto,
  ) {
    this.assertAdmin(actor);
    const db = this.requireDb();
    await db.transaction(async (tx) => {
      const [targetUser] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .for('update');
      if (!targetUser) throw new NotFoundException('User not found');

      const currentAssignments = await tx
        .select({ staffRoleId: userStaffRoles.staffRoleId })
        .from(userStaffRoles)
        .where(eq(userStaffRoles.userId, userId));
      const currentRoleIds = currentAssignments.map((item) => item.staffRoleId);
      const requestedIds = [...new Set(input.staffRoleIds)];
      const allRoleIds = [...new Set([...currentRoleIds, ...requestedIds])];
      if (allRoleIds.length > 0) {
        const roleRows = await tx
          .select({ id: staffRoles.id, status: staffRoles.status })
          .from(staffRoles)
          .where(inArray(staffRoles.id, allRoleIds))
          .orderBy(asc(staffRoles.id))
          .for('update');
        const rolesById = new Map(roleRows.map((role) => [role.id, role]));
        for (const roleId of requestedIds) {
          const role = rolesById.get(roleId);
          if (!role) throw new NotFoundException('Staff Role not found');
          if (role.status !== 'active') {
            throw new BadRequestException(
              'Only active Staff Roles may be assigned',
            );
          }
        }
      }

      const before = currentRoleIds;
      await tx.delete(userStaffRoles).where(eq(userStaffRoles.userId, userId));
      if (requestedIds.length > 0) {
        await tx.insert(userStaffRoles).values(
          requestedIds.map((staffRoleId) => ({
            userId,
            staffRoleId,
            assignedByUserId: actor.id,
          })),
        );
      }
      await this.writeAudit(
        tx,
        actor,
        'user.staff_roles_updated',
        null,
        userId,
        { staffRoleIds: before },
        { staffRoleIds: requestedIds },
      );
    });
    return this.getUser(userId);
  }

  async listUsers() {
    const db = this.requireDb();
    const [userRows, assignments] = await Promise.all([
      db
        .select({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
        })
        .from(users)
        .orderBy(asc(users.fullName)),
      db.select().from(userStaffRoles),
    ]);
    const rolesByUser = new Map<string, string[]>();
    for (const assignment of assignments) {
      const current = rolesByUser.get(assignment.userId) ?? [];
      current.push(assignment.staffRoleId);
      rolesByUser.set(assignment.userId, current);
    }
    return userRows.map((user) => ({
      ...user,
      staffRoleIds: rolesByUser.get(user.id) ?? [],
    }));
  }

  async getUser(userId: string) {
    const db = this.requireDb();
    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
      })
      .from(users)
      .where(eq(users.id, userId));
    if (!user) throw new NotFoundException('User not found');
    const assignments = await db
      .select({ staffRoleId: userStaffRoles.staffRoleId })
      .from(userStaffRoles)
      .where(eq(userStaffRoles.userId, userId));
    return {
      ...user,
      staffRoleIds: assignments.map((assignment) => assignment.staffRoleId),
    };
  }

  async getRole(roleId: string) {
    const db = this.requireDb();
    const [role] = await db
      .select()
      .from(staffRoles)
      .where(eq(staffRoles.id, roleId));
    if (!role) throw new NotFoundException('Staff Role not found');
    const [capabilityRows, layoutRows, assignmentRows, programRows] =
      await Promise.all([
        db
          .select({ key: staffRoleCapabilities.capabilityKey })
          .from(staffRoleCapabilities)
          .where(eq(staffRoleCapabilities.staffRoleId, roleId)),
        db
          .select({ navigationOrder: staffRoleLayouts.navigationOrder })
          .from(staffRoleLayouts)
          .where(eq(staffRoleLayouts.staffRoleId, roleId)),
        db
          .select({ userId: userStaffRoles.userId })
          .from(userStaffRoles)
          .where(eq(userStaffRoles.staffRoleId, roleId)),
        db
          .select({ programId: staffRolePrograms.programId })
          .from(staffRolePrograms)
          .where(eq(staffRolePrograms.staffRoleId, roleId)),
      ]);
    return this.toRoleDto(
      role,
      capabilityRows.map((item) => item.key),
      programRows.map((item) => item.programId),
      layoutRows[0]?.navigationOrder ?? [],
      assignmentRows.length,
    );
  }

  async listAudit() {
    return this.requireDb()
      .select()
      .from(staffRoleAudit)
      .orderBy(desc(staffRoleAudit.createdAt))
      .limit(100);
  }
}
