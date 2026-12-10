import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  programRegistrations,
  programs,
  subjects,
} from '../../db/schema.js';
import { UsersService } from '../users/users.service.js';
import type { ProgramDto, ProgramRegistrationDto } from './courses.dto.js';

@Injectable()
export class CoursesService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly usersService: UsersService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  async listPrograms(): Promise<ProgramDto[]> {
    const db = this.requireDb();
    const activePrograms = await db
      .select({
        id: programs.id,
        code: programs.code,
        name: programs.name,
        description: programs.description,
      })
      .from(programs)
      .where(eq(programs.isActive, true))
      .orderBy(asc(programs.name));

    if (activePrograms.length === 0) return [];

    const allSubjects = await db
      .select({
        id: subjects.id,
        programId: subjects.programId,
        code: subjects.code,
        name: subjects.name,
        sortOrder: subjects.sortOrder,
      })
      .from(subjects)
      .orderBy(asc(subjects.sortOrder), asc(subjects.code));

    const byProgram = new Map<string, ProgramDto['subjects']>();
    for (const s of allSubjects) {
      const list = byProgram.get(s.programId) ?? [];
      list.push({
        id: s.id,
        code: s.code,
        name: s.name,
        sortOrder: s.sortOrder,
      });
      byProgram.set(s.programId, list);
    }

    return activePrograms.map((p) => ({
      ...p,
      subjects: byProgram.get(p.id) ?? [],
    }));
  }

  async findActiveProgram(
    programId: string,
  ): Promise<{ id: string; code: string; name: string } | null> {
    const [program] = await this.requireDb()
      .select({
        id: programs.id,
        code: programs.code,
        name: programs.name,
      })
      .from(programs)
      .where(and(eq(programs.id, programId), eq(programs.isActive, true)))
      .limit(1);
    return program ?? null;
  }

  async listMyRegistrations(userId: string): Promise<ProgramRegistrationDto[]> {
    const rows = await this.requireDb()
      .select({
        programId: programs.id,
        code: programs.code,
        name: programs.name,
        registeredAt: programRegistrations.createdAt,
      })
      .from(programRegistrations)
      .innerJoin(programs, eq(programRegistrations.programId, programs.id))
      .where(eq(programRegistrations.userId, userId))
      .orderBy(asc(programs.name));

    return rows.map((r) => ({
      ...r,
      registeredAt: r.registeredAt.toISOString(),
    }));
  }

  async listRegisteredUserIds(programId: string): Promise<string[]> {
    const rows = await this.requireDb()
      .select({ userId: programRegistrations.userId })
      .from(programRegistrations)
      .where(eq(programRegistrations.programId, programId));
    return rows.map((row) => row.userId);
  }

  async isRegistered(userId: string, programId: string): Promise<boolean> {
    const [registration] = await this.requireDb()
      .select({ userId: programRegistrations.userId })
      .from(programRegistrations)
      .where(
        and(
          eq(programRegistrations.userId, userId),
          eq(programRegistrations.programId, programId),
        ),
      )
      .limit(1);
    return Boolean(registration);
  }

  async registerForProgram(
    userId: string,
    programId: string,
  ): Promise<ProgramRegistrationDto> {
    const db = this.requireDb();
    const [program] = await db
      .select({
        id: programs.id,
        code: programs.code,
        name: programs.name,
      })
      .from(programs)
      .where(and(eq(programs.id, programId), eq(programs.isActive, true)))
      .limit(1);

    if (!program) {
      throw new NotFoundException('Program not found');
    }

    await db
      .insert(programRegistrations)
      .values({ userId, programId })
      .onConflictDoNothing();

    const [reg] = await db
      .select({ createdAt: programRegistrations.createdAt })
      .from(programRegistrations)
      .where(
        and(
          eq(programRegistrations.userId, userId),
          eq(programRegistrations.programId, programId),
        ),
      )
      .limit(1);

    return {
      programId: program.id,
      code: program.code,
      name: program.name,
      registeredAt: (reg?.createdAt ?? new Date()).toISOString(),
    };
  }

  async unregisterFromProgram(userId: string, programId: string): Promise<void> {
    await this.requireDb()
      .delete(programRegistrations)
      .where(
        and(
          eq(programRegistrations.userId, userId),
          eq(programRegistrations.programId, programId),
        ),
      );
  }

  async completeOnboarding(
    userId: string,
    programIds: string[],
    targetExamDate: string,
  ): Promise<ProgramRegistrationDto[]> {
    const db = this.requireDb();
    const validPrograms = await db
      .select({ id: programs.id })
      .from(programs)
      .where(and(inArray(programs.id, programIds), eq(programs.isActive, true)));

    if (validPrograms.length === 0) {
      throw new NotFoundException('No valid active programs selected');
    }

    await db
      .insert(programRegistrations)
      .values(validPrograms.map((p) => ({ userId, programId: p.id })))
      .onConflictDoNothing();

    await this.usersService.setTargetExamDate(userId, targetExamDate);
    return this.listMyRegistrations(userId);
  }
}
