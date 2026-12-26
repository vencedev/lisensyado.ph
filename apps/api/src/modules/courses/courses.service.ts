import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  aliasedTable,
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  ne,
} from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database, DatabaseTransaction } from '../../db/index.js';
import {
  programChangeRequests,
  programRegistrations,
  programs,
  subjects,
  users,
} from '../../db/schema.js';
import { QueuesService } from '../../infra/redis/queues.service.js';
import { UsersService } from '../users/users.service.js';
import type {
  CreateProgramDto,
  CreateSubjectDto,
  ImportProgramExamJsonDto,
  ProgramChangeRequestDto,
  ProgramDto,
  ProgramRegistrationDto,
  SubjectDto,
  SubjectTreeDto,
  UpdateProgramExamInfoDto,
  UpdateSubjectDto,
} from './courses.dto.js';

function parseExamProgramJson(
  raw: string | null | undefined,
): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function summarizeExamProgramJson(doc: Record<string, unknown>): {
  examGuidelines: string | null;
  examCoverage: string | null;
} {
  const coverageLines: string[] = [];
  const guidelineLines: string[] = [];

  const meta = doc.document_metadata as Record<string, unknown> | undefined;
  if (meta && typeof meta === 'object') {
    if (typeof meta.title === 'string') {
      coverageLines.push(meta.title);
    }
    if (Array.isArray(meta.exam_dates) && meta.exam_dates.length > 0) {
      coverageLines.push(`Exam Dates: ${meta.exam_dates.join(', ')}`);
    }
  }

  const schedule = doc.schedule;
  if (Array.isArray(schedule)) {
    for (const dayEntry of schedule) {
      if (!dayEntry || typeof dayEntry !== 'object') continue;
      const d = dayEntry as Record<string, unknown>;
      const dayLabel = [d.day, d.date].filter(Boolean).join(' · ');
      if (dayLabel) coverageLines.push(`\n${dayLabel}`);
      if (Array.isArray(d.sessions)) {
        for (const sess of d.sessions) {
          if (!sess || typeof sess !== 'object') continue;
          const s = sess as Record<string, unknown>;
          const time = [s.time_start, s.time_end].filter(Boolean).join('–');
          const label =
            (typeof s.subject === 'string' && s.subject) ||
            (typeof s.activity === 'string' && s.activity) ||
            '';
          const weight =
            typeof s.relative_weight_percent === 'number'
              ? ` (${s.relative_weight_percent}%)`
              : '';
          if (label) {
            coverageLines.push(`• ${time ? `${time}: ` : ''}${label}${weight}`);
          }
          if (Array.isArray(s.topics) && s.topics.length > 0) {
            coverageLines.push(
              `  Topics: ${s.topics.filter((t): t is string => typeof t === 'string').join(', ')}`,
            );
          }
        }
      }
    }
  }

  const instructions = doc.general_instructions as
    Record<string, unknown> | undefined;
  if (instructions && typeof instructions === 'object') {
    const pushList = (heading: string, items: unknown) => {
      if (!Array.isArray(items) || items.length === 0) return;
      guidelineLines.push(`${heading}:`);
      for (const item of items) {
        if (typeof item === 'string') guidelineLines.push(`• ${item}`);
      }
      guidelineLines.push('');
    };
    pushList(
      'Reporting & Verification',
      instructions.reporting_and_verification,
    );
    if (
      instructions.dress_code &&
      typeof instructions.dress_code === 'object'
    ) {
      const dc = instructions.dress_code as Record<string, unknown>;
      pushList('Dress Code (Male)', dc.male);
      pushList('Dress Code (Female)', dc.female);
    }
    pushList(
      'Required & Allowed Items',
      instructions.required_and_allowed_items,
    );
    pushList('Exam Room Rules', instructions.exam_room_rules);
    pushList(
      'Strictly Prohibited Items',
      instructions.strictly_prohibited_items,
    );
  }

  const calcs = doc.allowed_calculators as Record<string, unknown> | undefined;
  if (calcs && typeof calcs === 'object') {
    guidelineLines.push('Allowed Calculators:');
    if (typeof calcs.reference === 'string') {
      guidelineLines.push(`• Reference: ${calcs.reference}`);
    }
    if (typeof calcs.notable_ban === 'string') {
      guidelineLines.push(`• Notable Ban: ${calcs.notable_ban}`);
    }
  }

  return {
    examGuidelines: guidelineLines.join('\n').trim() || null,
    examCoverage: coverageLines.join('\n').trim() || null,
  };
}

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

export function buildSubjectReorderUpdates(
  siblings: Array<{ id: string; sortOrder: number }>,
  subjectIds: string[],
): Array<{ id: string; sortOrder: number }> {
  const siblingsById = new Map(siblings.map((subject) => [subject.id, subject]));
  const requestedIds = new Set(subjectIds);
  if (
    subjectIds.length !== siblings.length ||
    requestedIds.size !== subjectIds.length ||
    siblings.some((subject) => !requestedIds.has(subject.id))
  ) {
    throw new ConflictException(
      'The Topic list changed. Refresh and try reordering again.',
    );
  }

  return subjectIds.flatMap((id, sortOrder) => {
    const sibling = siblingsById.get(id);
    if (!sibling) {
      throw new ConflictException(
        'The Topic list changed. Refresh and try reordering again.',
      );
    }
    return sibling.sortOrder === sortOrder ? [] : [{ id, sortOrder }];
  });
}

@Injectable()
export class CoursesService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly usersService: UsersService,
    @Optional() private readonly queuesService?: QueuesService,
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
          examGuidelines: dto.examGuidelines?.trim() || null,
          examCoverage: dto.examCoverage?.trim() || null,
          isActive: true,
        })
        .returning({
          id: programs.id,
          code: programs.code,
          name: programs.name,
          description: programs.description,
          examGuidelines: programs.examGuidelines,
          examCoverage: programs.examCoverage,
          examProgramJson: programs.examProgramJson,
        });
      if (!created)
        throw new ServiceUnavailableException('Unable to create Program');
      return {
        id: created.id,
        code: created.code,
        name: created.name,
        description: created.description,
        examGuidelines: created.examGuidelines,
        examCoverage: created.examCoverage,
        examProgram: parseExamProgramJson(created.examProgramJson),
        subjects: [],
      };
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
        examGuidelines: programs.examGuidelines,
        examCoverage: programs.examCoverage,
        examProgramJson: programs.examProgramJson,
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
      id: p.id,
      code: p.code,
      name: p.name,
      description: p.description,
      examGuidelines: p.examGuidelines,
      examCoverage: p.examCoverage,
      examProgram: parseExamProgramJson(p.examProgramJson),
      subjects: byProgram.get(p.id) ?? [],
    }));
  }

  async updateProgramExamInfo(
    programId: string,
    dto: UpdateProgramExamInfoDto,
  ): Promise<ProgramDto> {
    const db = this.requireDb();
    const [updated] = await db
      .update(programs)
      .set({
        ...(dto.examGuidelines !== undefined
          ? { examGuidelines: dto.examGuidelines?.trim() || null }
          : {}),
        ...(dto.examCoverage !== undefined
          ? { examCoverage: dto.examCoverage?.trim() || null }
          : {}),
      })
      .where(eq(programs.id, programId))
      .returning({
        id: programs.id,
        code: programs.code,
        name: programs.name,
        description: programs.description,
        examGuidelines: programs.examGuidelines,
        examCoverage: programs.examCoverage,
        examProgramJson: programs.examProgramJson,
      });

    if (!updated) {
      throw new NotFoundException('Program not found');
    }

    const programSubjects = await db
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

    return {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      description: updated.description,
      examGuidelines: updated.examGuidelines,
      examCoverage: updated.examCoverage,
      examProgram: parseExamProgramJson(updated.examProgramJson),
      subjects: programSubjects,
    };
  }

  async importProgramExamJson(
    programId: string,
    dto: ImportProgramExamJsonDto,
  ): Promise<ProgramDto> {
    const doc = dto.document;
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      throw new BadRequestException('Exam program JSON must be an object.');
    }
    const { examGuidelines, examCoverage } = summarizeExamProgramJson(doc);
    const db = this.requireDb();
    const [updated] = await db
      .update(programs)
      .set({
        examProgramJson: JSON.stringify(doc),
        examGuidelines,
        examCoverage,
      })
      .where(eq(programs.id, programId))
      .returning({
        id: programs.id,
        code: programs.code,
        name: programs.name,
        description: programs.description,
        examGuidelines: programs.examGuidelines,
        examCoverage: programs.examCoverage,
        examProgramJson: programs.examProgramJson,
      });

    if (!updated) {
      throw new NotFoundException('Program not found');
    }

    const programSubjects = await db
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

    return {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      description: updated.description,
      examGuidelines: updated.examGuidelines,
      examCoverage: updated.examCoverage,
      examProgram: parseExamProgramJson(updated.examProgramJson),
      subjects: programSubjects,
    };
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
            and(eq(subjects.id, parentId), eq(subjects.programId, programId)),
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

      let nextParentId: string | null | undefined = undefined;
      if (dto.parentId !== undefined) {
        if (dto.parentId === null) {
          nextParentId = null;
        } else {
          if (dto.parentId === subjectId) {
            throw new BadRequestException('A Topic cannot be its own parent');
          }
          const programSubjects = await tx
            .select({ id: subjects.id, parentId: subjects.parentId })
            .from(subjects)
            .where(eq(subjects.programId, programId));
          const byId = new Map(programSubjects.map((s) => [s.id, s.parentId]));
          if (!byId.has(dto.parentId)) {
            throw new NotFoundException('Target parent Topic not found');
          }
          let cursor: string | null | undefined = dto.parentId;
          while (cursor) {
            if (cursor === subjectId) {
              throw new BadRequestException(
                'Cannot move a Topic inside its own subtopic',
              );
            }
            cursor = byId.get(cursor) ?? null;
          }
          nextParentId = dto.parentId;
        }
      }

      const [updated] = await tx
        .update(subjects)
        .set({
          code,
          name: dto.name.trim(),
          description: dto.description.trim(),
          ...(nextParentId !== undefined ? { parentId: nextParentId } : {}),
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

  async reorderSubjects(
    programId: string,
    parentId: string | null,
    subjectIds: string[],
  ): Promise<void> {
    const db = this.requireDb();
    await db.transaction(async (tx) => {
      const [program] = await tx
        .select({ id: programs.id })
        .from(programs)
        .where(eq(programs.id, programId))
        .for('update')
        .limit(1);
      if (!program) throw new NotFoundException('Program not found');

      if (parentId !== null) {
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

      const siblings = await tx
        .select({ id: subjects.id, sortOrder: subjects.sortOrder })
        .from(subjects)
        .where(
          and(
            eq(subjects.programId, programId),
            parentId === null
              ? isNull(subjects.parentId)
              : eq(subjects.parentId, parentId),
          ),
        )
        .orderBy(asc(subjects.sortOrder), asc(subjects.id))
        .for('update');

      for (const update of buildSubjectReorderUpdates(siblings, subjectIds)) {
        await tx
          .update(subjects)
          .set({ sortOrder: update.sortOrder })
          .where(
            and(
              eq(subjects.id, update.id),
              eq(subjects.programId, programId),
            ),
          );
      }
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
      const [user] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
        .limit(1);
      if (!user) {
        throw new NotFoundException('User not found');
      }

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
        throw new ConflictException(
          'You already have a pending Program change request',
        );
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
        throw new ServiceUnavailableException(
          'Unable to create Program change request',
        );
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
        throw new ServiceUnavailableException(
          'Unable to load Program change request',
        );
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
      ? await query
          .where(eq(programChangeRequests.status, status))
          .orderBy(desc(programChangeRequests.requestedAt))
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
      if (!request)
        throw new NotFoundException('Program change request not found');
      if (request.status !== 'pending') {
        throw new ConflictException(
          'Program change request is no longer pending',
        );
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
    const approvedRequest = requests.find((item) => item.id === requestId);
    if (!approvedRequest) {
      throw new NotFoundException('Program change request not found');
    }
    await this.queuesService?.scheduleStudyPlanRefresh(
      approvedRequest.userId,
      approvedRequest.requestedProgramId,
    );
    return approvedRequest;
  }

  async adminChangeUserProgram(
    userId: string,
    programId: string,
    targetExamDate: string,
    adminUserId: string,
  ): Promise<void> {
    const db = this.requireDb();
    await db.transaction(async (tx) => {
      const [user] = await tx
        .select({ role: users.role })
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
        .limit(1);
      if (!user) {
        throw new NotFoundException('User not found');
      }
      if (user.role !== 'reviewee') {
        throw new BadRequestException(
          'Programs can only be changed for Reviewees',
        );
      }

      const [program] = await tx
        .select({ id: programs.id })
        .from(programs)
        .where(and(eq(programs.id, programId), eq(programs.isActive, true)))
        .limit(1);
      if (!program) {
        throw new NotFoundException('Program not found');
      }

      const decidedAt = new Date();
      await tx
        .update(programChangeRequests)
        .set({
          status: 'rejected',
          decidedAt,
          decidedByUserId: adminUserId,
          rejectionReason: 'Superseded by an Admin program change.',
        })
        .where(
          and(
            eq(programChangeRequests.userId, userId),
            eq(programChangeRequests.status, 'pending'),
          ),
        );

      await tx
        .delete(programRegistrations)
        .where(eq(programRegistrations.userId, userId));
      await tx.insert(programRegistrations).values({ userId, programId });
      await tx
        .update(users)
        .set({ targetExamDate })
        .where(eq(users.id, userId));
    });

    await this.queuesService?.scheduleStudyPlanRefresh(userId, programId);
  }

  async rejectProgramChangeRequest(
    requestId: string,
    adminUserId: string,
    reason?: string,
  ): Promise<ProgramChangeRequestDto> {
    const db = this.requireDb();
    return db
      .transaction(async (tx) => {
        const [request] = await tx
          .select()
          .from(programChangeRequests)
          .where(eq(programChangeRequests.id, requestId))
          .for('update')
          .limit(1);
        if (!request)
          throw new NotFoundException('Program change request not found');
        if (request.status !== 'pending') {
          throw new ConflictException(
            'Program change request is no longer pending',
          );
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
      })
      .then(async () => {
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

  async unregisterFromProgram(
    userId: string,
    programId: string,
  ): Promise<void> {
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
      .where(
        and(inArray(programs.id, programIds), eq(programs.isActive, true)),
      );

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
