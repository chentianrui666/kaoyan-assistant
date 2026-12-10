-- 信息广场自发帖：学生发组队请求，公司发招聘信息
CREATE TABLE "plaza_posts" (
    "id" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "role" "AccountType" NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "contact" TEXT,
    "region" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "plaza_posts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "plaza_posts_kind_created_at_idx" ON "plaza_posts"("kind", "created_at");
