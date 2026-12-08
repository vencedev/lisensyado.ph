import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import { users } from '../../db/schema.js';

export type PublicUser = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  targetExamDate: string | null;
};

export type UserRecord = PublicUser & {
  passwordHash: string | null;
};

@Injectable()
export class UsersService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database | null) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const [row] = await this.requireDb()
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        targetExamDate: users.targetExamDate,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);
    return row ?? null;
  }

  async findById(id: string): Promise<PublicUser | null> {
    const [row] = await this.requireDb()
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        targetExamDate: users.targetExamDate,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return row ?? null;
  }

  async createUser(input: {
    email: string;
    fullName: string;
    passwordHash: string | null;
    role?: string;
  }): Promise<PublicUser> {
    const [created] = await this.requireDb()
      .insert(users)
      .values({
        email: input.email.toLowerCase(),
        fullName: input.fullName,
        passwordHash: input.passwordHash,
        role: input.role ?? 'reviewee',
      })
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        targetExamDate: users.targetExamDate,
      });
    return created;
  }

  async listUsers(): Promise<PublicUser[]> {
    return this.requireDb()
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        targetExamDate: users.targetExamDate,
      })
      .from(users)
      .orderBy(asc(users.createdAt));
  }

  async setTargetExamDate(
    userId: string,
    targetExamDate: string,
  ): Promise<void> {
    await this.requireDb()
      .update(users)
      .set({ targetExamDate })
      .where(eq(users.id, userId));
  }

  async updateRole(
    userId: string,
    role: 'reviewee' | 'instructor' | 'admin',
  ): Promise<PublicUser | null> {
    const [updated] = await this.requireDb()
      .update(users)
      .set({ role })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        targetExamDate: users.targetExamDate,
      });
    return updated ?? null;
  }
}
