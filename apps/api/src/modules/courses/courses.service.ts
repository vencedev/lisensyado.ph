import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { aliasedTable, and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database, DatabaseTransaction } from '../../db/index.js';
import {
  programChangeRequests,
  programRegistrations,
  programs,
  subjects,
  users,
} from '../../db/schema.js';
import { UsersService } from '../users/users.service.js';
import type {
  CreateProgramDto,
  CreateSubjectDto,
  ProgramChangeRequestDto,
  ProgramDto,
  ProgramRegistrationDto,
  SubjectDto,
  SubjectTreeDto,
  UpdateSubjectDto,
} from './courses.dto.js';

export function buildSubjectTree(subjects: SubjectDto[]): SubjectTreeDto[] {
  const nodes: SubjectTreeDto[] = subjects.map((subject) => ({
    id: subject.id,
    parentId: subject.parentId,
    code: subject.code,
    name: subject.name,
    description: subject.description,
    sortOrder: subject.sortOrder,
    children: [],
  }));
  const nodesById = new Map(nodes.map((subject) => [subject.id, subject]));
  const roots: SubjectTreeDto[] = [];

  for (const subject of nodes) {
    const parent = subject.parentId
      ? nodesById.get(subject.parentId)
      : undefined;
    if (parent) parent.children.push(subject);
    else roots.push(subject);
  }

  return roots;
}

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

  async createProgram(dto: CreateProgramDto): Promise<ProgramDto> {
    const db = this.requireDb();
    try {
      const [created] = await db
        .insert(programs)
        .values({
          code: dto.code.trim(),
          name: dto.name.trim(),
          description: dto.description.trim(),
          isActive: true,
        })
        .returning({
          id: programs.id,
          code: programs.code,
          name: programs.name,
          description: programs.description,
        });
      if (!created) throw new ServiceUnavailableException('Unable to create Program');
      return { ...created, subjects: [] };
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === '23505'
      ) {
        throw new ConflictException('A Program with this code already exists');
      }
      throw error;
    }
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
        parentId: subjects.parentId,
        code: subjects.code,
        name: subjects.name,
        description: subjects.description,
        sortOrder: subjects.sortOrder,
      })
      .from(subjects)
      .orderBy(asc(subjects.sortOrder), asc(subjects.code));

    const byProgram = new Map<string, ProgramDto['subjects']>();
    for (const s of allSubjects) {
      const list = byProgram.get(s.programId) ?? [];
      list.push({
        id: s.id,
        parentId: s.parentId,
        code: s.code,
        name: s.name,
        description: s.description,
        sortOrder: s.sortOrder,
      });
      byProgram.set(s.programId, list);
    }

    return activePrograms.map((p) => ({
      ...p,
      subjects: byProgram.get(p.id) ?? [],
    }));
  }

  async listProgramTopicTree(programId: string): Promise<SubjectTreeDto[]> {
    const rows = await this.requireDb()
      .select({
        id: subjects.id,
        parentId: subjects.parentId,
        code: subjects.code,
        name: subjects.name,
        description: subjects.description,
        sortOrder: subjects.sortOrder,
      })
      .from(subjects)
      .where(eq(subjects.programId, programId))
      .orderBy(asc(subjects.sortOrder), asc(subjects.code));

    return buildSubjectTree(rows);
  }

  async createSubject(
    programId: string,
    dto: CreateSubjectDto,
  ): Promise<SubjectDto> {
    const db = this.requireDb();
    return db.transaction(async (tx) => {
      const [program] = await tx
        .select({ id: programs.id })
        .from(programs)
        .where(eq(programs.id, programId))
        .for('update')
        .limit(1);
      if (!program) {
        throw new NotFoundException('Program not found');
      }

      const parentId = dto.parentId ?? null;
      if (parentId) {
        const [parent] = await tx
          .select({ id: subjects.id })
          .from(subjects)
          .where(
            and(
              eq(subjects.id, parentId),
              eq(subjects.programId, programId),
            ),
          )
          .for('update')
          .limit(1);
        if (!parent) {
          throw new NotFoundException('Parent Topic not found in this Program');
        }
      }

      const existingSubjects = await tx
        .select({ sortOrder: subjects.sortOrder })
        .from(subjects)
        .where(eq(subjects.programId, programId))
        .orderBy(asc(subjects.sortOrder));
      const code = dto.code.trim().toUpperCase();
      const [created] = await tx
        .insert(subjects)
        .values({
          programId,
          parentId,
          code,
          name: dto.name.trim(),
          description: dto.description.trim(),
          sortOrder:
            existingSubjects.reduce(
              (maxSortOrder, subject) =>
                Math.max(maxSortOrder, subject.sortOrder),
              -1,
            ) + 1,
        })
        .onConflictDoNothing({
          target: [subjects.programId, subjects.code],
        })
        .returning();

      if (!created) {
        throw new ConflictException(
          'A Subject with this code already exists in this Program',
        );
      }
      return created;
    });
  }

  async updateSubject(
    programId: string,
    subjectId: string,
    dto: UpdateSubjectDto,
  ): Promise<SubjectDto> {
    const db = this.requireDb();
    return db.transaction(async (tx) => {
      const [program] = await tx
        .select({ id: programs.id })
        .from(programs)
        .where(eq(programs.id, programId))
        .for('update')
        .limit(1);
      if (!program) {
        throw new NotFoundException('Program not found');
      }

      const [subject] = await tx
        .select({ id: subjects.id })
        .from(subjects)
        .where(
          and(eq(subjects.id, subjectId), eq(subjects.programId, programId)),
        )
        .for('update')
        .limit(1);
      if (!subject) {
        throw new NotFoundException('Topic not found');
      }

      const code = dto.code.trim().toUpperCase();
      const [duplicate] = await tx
        .select({ id: subjects.id })
        .from(subjects)
        .where(
          and(
            eq(subjects.programId, programId),
            eq(subjects.code, code),
            ne(subjects.id, subjectId),
          ),
        )
        .limit(1);
      if (duplicate) {
        throw new ConflictException(
          'A Subject with this code already exists in this Program',
        );
      }

      const [updated] = await tx
        .update(subjects)
        .set({
          code,
          name: dto.name.trim(),
          description: dto.description.trim(),
        })
        .where(
          and(eq(subjects.id, subjectId), eq(subjects.programId, programId)),
        )
        .returning();
      if (!updated) {
        throw new NotFoundException('Topic not found');
      }
      return updated;
    });
  }

  async lockSubjectForDeletion(
    tx: DatabaseTransaction,
    programId: string,
    subjectId: string,
  ): Promise<void> {
    const [subject] = await tx
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.programId, programId)))
      .for('update')
      .limit(1);
    if (!subject) throw new NotFoundException('Topic not found');
  }

  async deleteSubjectInTransaction(
    tx: DatabaseTransaction,
    programId: string,
    subjectId: string,
  ): Promise<void> {
    const deleted = await tx
      .delete(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.programId, programId)))
      .returning({ id: subjects.id });
    if (deleted.length === 0) throw new NotFoundException('Topic not found');
  }

  async assertSubjectHasNoChildren(
    tx: DatabaseTransaction,
    programId: string,
    subjectId: string,
  ): Promise<void> {
    const [child] = await tx
      .select({ id: subjects.id })
      .from(subjects)
      .where(
        and(
          eq(subjects.programId, programId),
          eq(subjects.parentId, subjectId),
        ),
      )
      .limit(1);
    if (child) {
      throw new ConflictException(
        'Remove child Topics before deleting this Topic',
      );
    }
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

  async listMyProgramChangeRequests(
    userId: string,
  ): Promise<ProgramChangeRequestDto[]> {
    const currentPrograms = aliasedTable(programs, 'current_program');
    const requestedPrograms = aliasedTable(programs, 'requested_program');
    const rows = await this.requireDb()
      .select({
        id: programChangeRequests.id,
        userId: programChangeRequests.userId,
        status: programChangeRequests.status,
        currentProgramId: programChangeRequests.currentProgramId,
        currentProgramCode: currentPrograms.code,
        currentProgramName: currentPrograms.name,
        requestedProgramId: programChangeRequests.requestedProgramId,
        requestedProgramCode: requestedPrograms.code,
        requestedProgramName: requestedPrograms.name,
        targetExamDate: programChangeRequests.targetExamDate,
        requestedAt: programChangeRequests.requestedAt,
        decidedAt: programChangeRequests.decidedAt,
        rejectionReason: programChangeRequests.rejectionReason,
        userFullName: users.fullName,
        userEmail: users.email,
      })
      .from(programChangeRequests)
      .innerJoin(users, eq(users.id, programChangeRequests.userId))
      .innerJoin(
        currentPrograms,
        eq(currentPrograms.id, programChangeRequests.currentProgramId),
      )
      .innerJoin(
        requestedPrograms,
        eq(requestedPrograms.id, programChangeRequests.requestedProgramId),
      )
      .where(eq(programChangeRequests.userId, userId))
      .orderBy(desc(programChangeRequests.requestedAt));
    return rows.map((row) => ({
      ...row,
      status: row.status as 'pending' | 'approved' | 'rejected',
      requestedAt: row.requestedAt.toISOString(),
      decidedAt: row.decidedAt?.toISOString() ?? null,
    }));
  }

  async requestProgramChange(
    userId: string,
    requestedProgramId: string,
    targetExamDate: string,
  ): Promise<ProgramChangeRequestDto> {
    const db = this.requireDb();
    return db.transaction(async (tx) => {
      const [pending] = await tx
        .select({ id: programChangeRequests.id })
        .from(programChangeRequests)
        .where(
          and(
            eq(programChangeRequests.userId, userId),
            eq(programChangeRequests.status, 'pending'),
          ),
        )
        .limit(1);
      if (pending) {
        throw new ConflictException('You already have a pending Program change request');
      }

      const [current] = await tx
        .select({
          programId: programRegistrations.programId,
        })
        .from(programRegistrations)
        .where(eq(programRegistrations.userId, userId))
        .limit(1);
      if (!current) {
        throw new BadRequestException('You do not have a registered Program');
      }

      const [requested] = await tx
        .select({ id: programs.id })
        .from(programs)
        .where(
          and(eq(programs.id, requestedProgramId), eq(programs.isActive, true)),
        )
        .limit(1);
      if (!requested) {
        throw new NotFoundException('Requested Program not found');
      }
      if (requested.id === current.programId) {
        throw new BadRequestException('Select a different Program');
      }

      const [created] = await tx
        .insert(programChangeRequests)
        .values({
          userId,
          currentProgramId: current.programId,
          requestedProgramId,
          targetExamDate,
          status: 'pending',
        })
        .returning();
      if (!created) {
        throw new ServiceUnavailableException('Unable to create Program change request');
      }

      const [row] = await tx
        .select({
          id: programChangeRequests.id,
          userId: users.id,
          userFullName: users.fullName,
          userEmail: users.email,
          status: programChangeRequests.status,
          currentProgramId: programChangeRequests.currentProgramId,
          currentProgramCode: programs.code,
          currentProgramName: programs.name,
          requestedProgramId: programChangeRequests.requestedProgramId,
          targetExamDate: programChangeRequests.targetExamDate,
          requestedAt: programChangeRequests.requestedAt,
          decidedAt: programChangeRequests.decidedAt,
          rejectionReason: programChangeRequests.rejectionReason,
        })
        .from(programChangeRequests)
        .innerJoin(users, eq(users.id, programChangeRequests.userId))
        .innerJoin(
          programs,
          eq(programs.id, programChangeRequests.currentProgramId),
        )
        .where(eq(programChangeRequests.id, created.id))
        .limit(1);
      if (!row) {
        throw new ServiceUnavailableException('Unable to load Program change request');
      }
      const [requestedProgram] = await tx
        .select({ code: programs.code, name: programs.name })
        .from(programs)
        .where(eq(programs.id, requestedProgramId))
        .limit(1);
      return {
        ...row,
        status: row.status as 'pending' | 'approved' | 'rejected',
        requestedProgramCode: requestedProgram?.code ?? '',
        requestedProgramName: requestedProgram?.name ?? '',
        requestedAt: row.requestedAt.toISOString(),
        decidedAt: row.decidedAt?.toISOString() ?? null,
      };
    });
  }

  async listProgramChangeRequests(): Promise<ProgramChangeRequestDto[]> {
    return this.listProgramChangeRequestsByStatus();
  }

  private async listProgramChangeRequestsByStatus(
    status?: 'pending' | 'approved' | 'rejected',
  ): Promise<ProgramChangeRequestDto[]> {
    const currentPrograms = aliasedTable(programs, 'admin_current_program');
    const requestedPrograms = aliasedTable(programs, 'admin_requested_program');
    let query = this.requireDb()
      .select({
        id: programChangeRequests.id,
        userId: programChangeRequests.userId,
        userFullName: users.fullName,
        userEmail: users.email,
        status: programChangeRequests.status,
        currentProgramId: programChangeRequests.currentProgramId,
        currentProgramCode: currentPrograms.code,
        currentProgramName: currentPrograms.name,
        requestedProgramId: programChangeRequests.requestedProgramId,
        requestedProgramCode: requestedPrograms.code,
        requestedProgramName: requestedPrograms.name,
        targetExamDate: programChangeRequests.targetExamDate,
        requestedAt: programChangeRequests.requestedAt,
        decidedAt: programChangeRequests.decidedAt,
        rejectionReason: programChangeRequests.rejectionReason,
      })
      .from(programChangeRequests)
      .innerJoin(users, eq(users.id, programChangeRequests.userId))
      .innerJoin(
        currentPrograms,
        eq(currentPrograms.id, programChangeRequests.currentProgramId),
      )
      .innerJoin(
        requestedPrograms,
        eq(requestedPrograms.id, programChangeRequests.requestedProgramId),
      );
    const rows = status
      ? await query.where(eq(programChangeRequests.status, status)).orderBy(desc(programChangeRequests.requestedAt))
      : await query.orderBy(desc(programChangeRequests.requestedAt));
    return rows.map((row) => ({
      ...row,
      status: row.status as 'pending' | 'approved' | 'rejected',
      requestedAt: row.requestedAt.toISOString(),
      decidedAt: row.decidedAt?.toISOString() ?? null,
    }));
  }

  async approveProgramChangeRequest(
    requestId: string,
    adminUserId: string,
  ): Promise<ProgramChangeRequestDto> {
    const db = this.requireDb();
    await db.transaction(async (tx) => {
      const [request] = await tx
        .select()
        .from(programChangeRequests)
        .where(eq(programChangeRequests.id, requestId))
        .for('update')
        .limit(1);
      if (!request) throw new NotFoundException('Program change request not found');
      if (request.status !== 'pending') {
        throw new ConflictException('Program change request is no longer pending');
      }

      await tx
        .delete(programRegistrations)
        .where(eq(programRegistrations.userId, request.userId));
      await tx.insert(programRegistrations).values({
        userId: request.userId,
        programId: request.requestedProgramId,
      });
      await tx
        .update(users)
        .set({ targetExamDate: request.targetExamDate })
        .where(eq(users.id, request.userId));
      await tx
        .update(programChangeRequests)
        .set({
          status: 'approved',
          decidedAt: new Date(),
          decidedByUserId: adminUserId,
          rejectionReason: null,
        })
        .where(eq(programChangeRequests.id, requestId));
    });
    const requests = await this.listProgramChangeRequestsByStatus();
    return requests.find((item) => item.id === requestId)!;
  }

  async rejectProgramChangeRequest(
    requestId: string,
    adminUserId: string,
    reason?: string,
  ): Promise<ProgramChangeRequestDto> {
    const db = this.requireDb();
    return db.transaction(async (tx) => {
      const [request] = await tx
        .select()
        .from(programChangeRequests)
        .where(eq(programChangeRequests.id, requestId))
        .for('update')
        .limit(1);
      if (!request) throw new NotFoundException('Program change request not found');
      if (request.status !== 'pending') {
        throw new ConflictException('Program change request is no longer pending');
      }
      await tx
        .update(programChangeRequests)
        .set({
          status: 'rejected',
          decidedAt: new Date(),
          decidedByUserId: adminUserId,
          rejectionReason: reason?.trim() || null,
        })
        .where(eq(programChangeRequests.id, requestId));
    }).then(async () => {
      const requests = await this.listProgramChangeRequestsByStatus();
      return requests.find((item) => item.id === requestId)!;
    });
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

  async getProgramCatalogStats(): Promise<
    Array<{
      id: string;
      code: string;
      name: string;
      isActive: boolean;
      enrolledReviewees: number;
      subjectsCount: number;
    }>
  > {
    const db = this.requireDb();
    const [programRows, regRows, subjectRows] = await Promise.all([
      db
        .select({
          id: programs.id,
          code: programs.code,
          name: programs.name,
          isActive: programs.isActive,
        })
        .from(programs)
        .orderBy(asc(programs.code)),
      db
        .select({
          programId: programRegistrations.programId,
        })
        .from(programRegistrations),
      db
        .select({
          programId: subjects.programId,
        })
        .from(subjects),
    ]);

    const regCounts = new Map<string, number>();
    for (const row of regRows) {
      regCounts.set(row.programId, (regCounts.get(row.programId) ?? 0) + 1);
    }

    const subjectCounts = new Map<string, number>();
    for (const row of subjectRows) {
      subjectCounts.set(
        row.programId,
        (subjectCounts.get(row.programId) ?? 0) + 1,
      );
    }

    return programRows.map((p) => ({
      ...p,
      enrolledReviewees: regCounts.get(p.id) ?? 0,
      subjectsCount: subjectCounts.get(p.id) ?? 0,
    }));
  }
}
