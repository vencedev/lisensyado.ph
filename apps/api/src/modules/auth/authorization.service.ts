import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  staffRoleCapabilities,
  staffRoleLayouts,
  staffRolePrograms,
  staffRoles,
  userStaffRoles,
} from '../../db/schema.js';
import {
  CAPABILITY_CATALOG,
  getDefaultNavigationOrder,
  getRoleNavigation,
  type CapabilityKey,
} from './authorization.constants.js';

export type StaffRolePortalAccess = {
  id: string;
  name: string;
  programScope: 'all' | 'selected';
  programIds: string[];
  capabilities: string[];
  navigationOrder: string[];
  navigation: { href: string; label: string }[];
};

export type UserPortalAccess = {
  capabilities: string[];
  staffRoles: StaffRolePortalAccess[];
};

@Injectable()
export class AuthorizationService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database | null) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  async getEffectiveCapabilities(
    userId: string,
    builtInRole: string,
  ): Promise<string[]> {
    if (builtInRole === 'admin') {
      return CAPABILITY_CATALOG.map((capability) => capability.key);
    }

    const rows = await this.requireDb()
      .select({ key: staffRoleCapabilities.capabilityKey })
      .from(userStaffRoles)
      .innerJoin(
        staffRoles,
        and(
          eq(staffRoles.id, userStaffRoles.staffRoleId),
          eq(staffRoles.status, 'active'),
        ),
      )
      .innerJoin(
        staffRoleCapabilities,
        eq(staffRoleCapabilities.staffRoleId, staffRoles.id),
      )
      .where(eq(userStaffRoles.userId, userId));

    return [...new Set(rows.map((row) => row.key))];
  }

  async hasAllCapabilities(
    userId: string,
    builtInRole: string,
    required: readonly CapabilityKey[],
  ): Promise<boolean> {
    if (builtInRole === 'admin') return true;
    if (required.length === 0) return true;
    const granted = new Set(
      await this.getEffectiveCapabilities(userId, builtInRole),
    );
    return required.every((capability) => granted.has(capability));
  }

  async hasAnyCapability(
    userId: string,
    builtInRole: string,
    accepted: readonly CapabilityKey[],
  ): Promise<boolean> {
    if (builtInRole === 'admin') return true;
    if (accepted.length === 0) return true;
    const granted = new Set(
      await this.getEffectiveCapabilities(userId, builtInRole),
    );
    return accepted.some((capability) => granted.has(capability));
  }

  async getPortalAccess(
    userId: string,
    builtInRole: string,
  ): Promise<UserPortalAccess> {
    const db = this.requireDb();
    const roleQuery = db
      .select({
        id: staffRoles.id,
        name: staffRoles.name,
        programScope: staffRoles.programScope,
        capability: staffRoleCapabilities.capabilityKey,
        navigationOrder: staffRoleLayouts.navigationOrder,
      })
      .from(staffRoles)
      .leftJoin(
        staffRoleCapabilities,
        eq(staffRoleCapabilities.staffRoleId, staffRoles.id),
      )
      .leftJoin(
        staffRoleLayouts,
        eq(staffRoleLayouts.staffRoleId, staffRoles.id),
      )
      .where(eq(staffRoles.status, 'active'))
      .orderBy(asc(staffRoles.name));

    const rows =
      builtInRole === 'admin'
        ? await roleQuery
        : await db
            .select({
              id: staffRoles.id,
              name: staffRoles.name,
              programScope: staffRoles.programScope,
              capability: staffRoleCapabilities.capabilityKey,
              navigationOrder: staffRoleLayouts.navigationOrder,
            })
            .from(userStaffRoles)
            .innerJoin(
              staffRoles,
              eq(staffRoles.id, userStaffRoles.staffRoleId),
            )
            .leftJoin(
              staffRoleCapabilities,
              eq(staffRoleCapabilities.staffRoleId, staffRoles.id),
            )
            .leftJoin(
              staffRoleLayouts,
              eq(staffRoleLayouts.staffRoleId, staffRoles.id),
            )
            .where(
              and(
                eq(userStaffRoles.userId, userId),
                eq(staffRoles.status, 'active'),
              ),
            )
            .orderBy(asc(staffRoles.name));

    const grouped = new Map<
      string,
      {
        id: string;
        name: string;
        programScope: 'all' | 'selected';
        capabilities: Set<string>;
        navigationOrder: string[];
      }
    >();
    for (const row of rows) {
      let role = grouped.get(row.id);
      if (!role) {
        role = {
          id: row.id,
          name: row.name,
          programScope: row.programScope as 'all' | 'selected',
          capabilities: new Set<string>(),
          navigationOrder: row.navigationOrder ?? [],
        };
        grouped.set(row.id, role);
      }
      if (row.capability) role.capabilities.add(row.capability);
    }

    const roleIds = [...grouped.keys()];
    const programRows =
      roleIds.length === 0
        ? []
        : await db
            .select({
              roleId: staffRolePrograms.staffRoleId,
              programId: staffRolePrograms.programId,
            })
            .from(staffRolePrograms)
            .where(inArray(staffRolePrograms.staffRoleId, roleIds));
    const programIdsByRole = new Map<string, string[]>();
    for (const roleId of roleIds) programIdsByRole.set(roleId, []);
    for (const row of programRows) {
      programIdsByRole.get(row.roleId)?.push(row.programId);
    }

    const staffRoleAccess = [...grouped.values()].map((role) => {
      const capabilities = [...role.capabilities];
      const navigation = getRoleNavigation(capabilities);
      const order = new Map(
        role.navigationOrder.map((href, index) => [href, index]),
      );
      navigation.sort(
        (left, right) =>
          (order.get(left.href) ?? Number.MAX_SAFE_INTEGER) -
          (order.get(right.href) ?? Number.MAX_SAFE_INTEGER),
      );
      const navigationOrder =
        role.navigationOrder.length > 0
          ? navigation.map((item) => item.href)
          : getDefaultNavigationOrder(capabilities);

      return {
        id: role.id,
        name: role.name,
        programScope: role.programScope,
        programIds: programIdsByRole.get(role.id) ?? [],
        capabilities,
        navigationOrder,
        navigation,
      };
    });

    const capabilities =
      builtInRole === 'admin'
        ? CAPABILITY_CATALOG.map((capability) => capability.key)
        : [...new Set(staffRoleAccess.flatMap((role) => role.capabilities))];

    return { capabilities, staffRoles: staffRoleAccess };
  }
}
