-- CreateEnum
CREATE TYPE "TaskKind" AS ENUM ('GPA', 'COMPETITION', 'RESEARCH', 'INTERNSHIP', 'MATERIAL');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('TODO', 'DOING', 'DONE', 'SKIPPED');

-- CreateEnum
CREATE TYPE "PlanTier" AS ENUM ('REACH', 'MATCH', 'SAFE');

-- CreateEnum
CREATE TYPE "GoalStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "DegreeType" AS ENUM ('ACADEMIC', 'PROFESSIONAL');

-- CreateEnum
CREATE TYPE "ResourceKind" AS ENUM ('COMPETITION', 'RESEARCH', 'INTERNSHIP');

-- CreateEnum
CREATE TYPE "AgentStage" AS ENUM ('ORIENTATION', 'QA', 'PLANNING');

-- CreateEnum
CREATE TYPE "ConfirmerRole" AS ENUM ('MENTOR', 'TEACHER', 'ENTERPRISE', 'ORGANIZER');

-- CreateTable
CREATE TABLE "students" (
    "id" TEXT NOT NULL,
    "session_token" TEXT NOT NULL,
    "nickname" TEXT NOT NULL,
    "school" TEXT,
    "major_code" TEXT,
    "major_name" TEXT,
    "grade" INTEGER,
    "gpa" DOUBLE PRECISION,
    "gpa_rank" TEXT,
    "region" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "semester_gpas" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "gpa" DOUBLE PRECISION NOT NULL,
    "rank" TEXT,
    "credit_total" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "semester_gpas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goals" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "major_code" TEXT NOT NULL,
    "major_name" TEXT NOT NULL,
    "degree_type" "DegreeType" NOT NULL DEFAULT 'ACADEMIC',
    "exam_year" INTEGER NOT NULL,
    "regions" TEXT[],
    "est_score" INTEGER,
    "status" "GoalStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_items" (
    "id" TEXT NOT NULL,
    "goal_id" TEXT NOT NULL,
    "school_code" TEXT NOT NULL,
    "school_name" TEXT NOT NULL,
    "major_name" TEXT NOT NULL,
    "tier" "PlanTier" NOT NULL,
    "retest_line" INTEGER,
    "admit_ratio" DOUBLE PRECISION,
    "gap_score" INTEGER,
    "gap_reason" TEXT,
    "basis" JSONB,
    "source_refs" TEXT[],
    "is_rule_only" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "benchmarks" (
    "id" TEXT NOT NULL,
    "school_code" TEXT NOT NULL,
    "school_name" TEXT NOT NULL,
    "major_code" TEXT NOT NULL,
    "major_name" TEXT NOT NULL,
    "degree_type" "DegreeType" NOT NULL DEFAULT 'ACADEMIC',
    "year" INTEGER NOT NULL,
    "region" TEXT,
    "retest_line" INTEGER,
    "admit_min" INTEGER,
    "admit_max" INTEGER,
    "applicants" INTEGER,
    "admits" INTEGER,
    "source_url" TEXT NOT NULL,
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "benchmarks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "goal_id" TEXT,
    "plan_item_id" TEXT,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "kind" "TaskKind" NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 2,
    "due_date" TIMESTAMP(3),
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_logs" (
    "id" TEXT NOT NULL,
    "task_id" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "minutes" INTEGER,
    "logged_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliverables" (
    "id" TEXT NOT NULL,
    "task_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "file_url" TEXT,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deliverables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidences" (
    "id" TEXT NOT NULL,
    "deliverable_id" TEXT NOT NULL,
    "confirmer_name" TEXT NOT NULL,
    "confirmer_role" "ConfirmerRole" NOT NULL,
    "confirmer_contact" TEXT,
    "confirmed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "remark" TEXT,

    CONSTRAINT "evidences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experience_cards" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "items" JSONB NOT NULL,
    "share_slug" TEXT NOT NULL,
    "exported_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "experience_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resources" (
    "id" TEXT NOT NULL,
    "kind" "ResourceKind" NOT NULL,
    "title" TEXT NOT NULL,
    "organizer" TEXT,
    "deadline" TIMESTAMP(3),
    "start_at" TIMESTAMP(3),
    "url" TEXT NOT NULL,
    "tags" TEXT[],
    "major_codes" TEXT[],
    "region" TEXT,
    "source" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kb_docs" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "major_code" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT 'MATH',
    "source_url" TEXT,
    "chunk_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kb_docs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kb_chunks" (
    "id" TEXT NOT NULL,
    "doc_id" TEXT NOT NULL,
    "ord" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "tokens" INTEGER,
    "embedding" vector(1024),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kb_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_items" (
    "id" TEXT NOT NULL,
    "major_code" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT 'MATH',
    "doc_id" TEXT,
    "stem" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "answer" TEXT NOT NULL,
    "explanation" TEXT,

    CONSTRAINT "quiz_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_attempts" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "chosen" TEXT NOT NULL,
    "correct" BOOLEAN NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_sessions" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "goal_id" TEXT,
    "stage" "AgentStage" NOT NULL DEFAULT 'ORIENTATION',
    "slots" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),

    CONSTRAINT "agent_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_messages" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "citations" JSONB,
    "tool_calls" JSONB,
    "model_used" TEXT,
    "degraded" BOOLEAN NOT NULL DEFAULT false,
    "latency_ms" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "students_session_token_key" ON "students"("session_token");

-- CreateIndex
CREATE UNIQUE INDEX "semester_gpas_student_id_term_key" ON "semester_gpas"("student_id", "term");

-- CreateIndex
CREATE INDEX "goals_student_id_status_idx" ON "goals"("student_id", "status");

-- CreateIndex
CREATE INDEX "plan_items_goal_id_tier_idx" ON "plan_items"("goal_id", "tier");

-- CreateIndex
CREATE INDEX "benchmarks_major_code_year_idx" ON "benchmarks"("major_code", "year");

-- CreateIndex
CREATE UNIQUE INDEX "benchmarks_school_code_major_code_degree_type_year_key" ON "benchmarks"("school_code", "major_code", "degree_type", "year");

-- CreateIndex
CREATE INDEX "tasks_student_id_status_due_date_idx" ON "tasks"("student_id", "status", "due_date");

-- CreateIndex
CREATE INDEX "task_logs_task_id_logged_at_idx" ON "task_logs"("task_id", "logged_at");

-- CreateIndex
CREATE INDEX "deliverables_task_id_idx" ON "deliverables"("task_id");

-- CreateIndex
CREATE INDEX "evidences_deliverable_id_idx" ON "evidences"("deliverable_id");

-- CreateIndex
CREATE UNIQUE INDEX "evidences_deliverable_id_confirmer_name_key" ON "evidences"("deliverable_id", "confirmer_name");

-- CreateIndex
CREATE UNIQUE INDEX "experience_cards_share_slug_key" ON "experience_cards"("share_slug");

-- CreateIndex
CREATE INDEX "experience_cards_student_id_idx" ON "experience_cards"("student_id");

-- CreateIndex
CREATE INDEX "resources_kind_deadline_idx" ON "resources"("kind", "deadline");

-- CreateIndex
CREATE INDEX "resources_region_idx" ON "resources"("region");

-- CreateIndex
CREATE INDEX "kb_docs_major_code_idx" ON "kb_docs"("major_code");

-- CreateIndex
CREATE INDEX "kb_docs_subject_idx" ON "kb_docs"("subject");

-- CreateIndex
CREATE INDEX "kb_chunks_doc_id_idx" ON "kb_chunks"("doc_id");

-- CreateIndex
CREATE UNIQUE INDEX "kb_chunks_doc_id_ord_key" ON "kb_chunks"("doc_id", "ord");

-- CreateIndex
CREATE INDEX "quiz_items_major_code_idx" ON "quiz_items"("major_code");

-- CreateIndex
CREATE INDEX "quiz_items_subject_idx" ON "quiz_items"("subject");

-- CreateIndex
CREATE INDEX "quiz_attempts_student_id_created_at_idx" ON "quiz_attempts"("student_id", "created_at");

-- CreateIndex
CREATE INDEX "agent_sessions_student_id_created_at_idx" ON "agent_sessions"("student_id", "created_at");

-- CreateIndex
CREATE INDEX "agent_messages_session_id_created_at_idx" ON "agent_messages"("session_id", "created_at");

-- AddForeignKey
ALTER TABLE "semester_gpas" ADD CONSTRAINT "semester_gpas_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_plan_item_id_fkey" FOREIGN KEY ("plan_item_id") REFERENCES "plan_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_logs" ADD CONSTRAINT "task_logs_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverables" ADD CONSTRAINT "deliverables_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidences" ADD CONSTRAINT "evidences_deliverable_id_fkey" FOREIGN KEY ("deliverable_id") REFERENCES "deliverables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experience_cards" ADD CONSTRAINT "experience_cards_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kb_chunks" ADD CONSTRAINT "kb_chunks_doc_id_fkey" FOREIGN KEY ("doc_id") REFERENCES "kb_docs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "quiz_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_messages" ADD CONSTRAINT "agent_messages_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "agent_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
