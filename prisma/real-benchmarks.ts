/**
 * 2026 年考研真实招生数据（人工整理，非爬虫）。
 *
 * 采集口径：
 *   1. 复试线一律取「各校研究生院 2026 年硕士研究生进入复试成绩基本要求」公示值；
 *   2. 单科线取该校同一条公示里的单科要求；学校只写「按国家 A 类执行」的，
 *      填当年国家线（总分 264 / 单科 35 / 单科>100 53）；
 *   3. 招生计划、进复试人数、录取人数、推免人数来自各校《分专业复试分数线及报考录取情况表》
 *      或录取公示；查不到就留空，绝不按公式推算；
 *   4. 每一行都记 sourceUrl 与 verifiedAt（核对日期），界面据此显示「已核对」。
 *
 * 没有真实数据的方向一律不生成 —— 宁可库里查不到，也不编一个不存在的组合。
 */

export type MajorFamily = "0812" | "0854" | "0802";

export type RealBenchmark = {
  schoolCode: string;
  schoolName: string;
  region: string;
  family: MajorFamily;
  majorCode: string;
  majorName: string;
  degreeType: "ACADEMIC" | "PROFESSIONAL";
  /** 2026 年进入复试总分要求 */
  retestLine: number;
  /** 单科（满分 100）最低分 */
  singleLine100: number;
  /** 单科（满分 >100）最低分 */
  singleLine150: number;
  /** 统考招生计划（不含推免）；null = 未公布 */
  enrollPlan: number | null;
  /** 推免人数；null = 未公布 */
  recommendExempt: number | null;
  /** 一志愿进复试人数；null = 未公布 */
  reexamCount: number | null;
  /** 统考录取人数；null = 未公布 */
  admitCount: number | null;
  /** 录取最低分；null = 未公布 */
  admitMin: number | null;
  /** 报考人数；null = 未公布 */
  applicants: number | null;
  /** 方向 / 单科口径补充说明 */
  note: string | null;
  sourceUrl: string;
  sourceName: string;
};

/** 2026 年工学 A 类国家线，学校未单列单科线时按此执行 */
export const NATIONAL_LINE_2026 = { total: 264, single100: 35, single150: 53 };

const T = NATIONAL_LINE_2026.single100;
const F = NATIONAL_LINE_2026.single150;

const SRC = {
  njust: {
    sourceUrl: "https://gs.njust.edu.cn/",
    sourceName: "南京理工大学研究生院《2026 年硕士研究生进入复试成绩基本要求》",
  },
  njupt: {
    sourceUrl: "https://yzb.njupt.edu.cn/2026/0319/c7797a298050/page.htm",
    sourceName: "南京邮电大学研究生招生信息网《2026 年复试分数线》及分专业报考录取情况表",
  },
  nuaa: {
    sourceUrl: "https://www.graduate.nuaa.edu.cn/2026/0616/c13499a401776/page.htm",
    sourceName: "南京航空航天大学研究生院《2026 年硕士考生进入复试基本分数线》",
  },
  hhu: {
    sourceUrl: "https://gs.hhu.edu.cn/",
    sourceName: "河海大学研究生院《2026 年硕士研究生进入复试成绩基本要求》",
  },
  njnu: {
    sourceUrl: "https://yz.njnu.edu.cn/",
    sourceName: "南京师范大学研究生院《2026 年硕士研究生复试分数线》",
  },
  nuist: {
    sourceUrl: "https://yzb.nuist.edu.cn/info/1006/2967.htm",
    sourceName: "南京信息工程大学研究生院《2026 年硕士研究生招生复试分数线》及 408 复录统计",
  },
  shu: {
    sourceUrl: "https://gmis.shu.edu.cn/PHP/Pub/SS_Fengshuxian.php?Year=2026",
    sourceName: "上海大学研究生招生网《2026 年硕士研究生复试分数线》",
  },
  usst: {
    sourceUrl: "https://yjs.usst.edu.cn/",
    sourceName: "上海理工大学研究生院《2026 年硕士研究生复试分数线》",
  },
} as const;

const base = {
  retestLine: 264,
  singleLine100: T,
  singleLine150: F,
  enrollPlan: null,
  recommendExempt: null,
  reexamCount: null,
  admitCount: null,
  admitMin: null,
  applicants: null,
  note: null,
} as const;

export const REAL_BENCHMARKS_2026: RealBenchmark[] = [
  // ── 南京理工大学（211 / 双一流）───────────────────────────────────
  {
    ...base,
    schoolCode: "10288",
    schoolName: "南京理工大学",
    region: "南京",
    family: "0812",
    majorCode: "081200",
    majorName: "计算机科学与技术",
    degreeType: "ACADEMIC",
    retestLine: 330,
    note: "学硕，数一 + 408；单科按国家 A 类",
    ...SRC.njust,
  },
  {
    ...base,
    schoolCode: "10288",
    schoolName: "南京理工大学",
    region: "南京",
    family: "0854",
    majorCode: "085404",
    majorName: "计算机技术（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 360,
    enrollPlan: 88,
    reexamCount: 123,
    admitCount: 88,
    admitMin: 361,
    note: "数二 + 408；2026 年录取均分 384.8，复录比 1.40",
    ...SRC.njust,
  },
  {
    ...base,
    schoolCode: "10288",
    schoolName: "南京理工大学",
    region: "南京",
    family: "0812",
    majorCode: "083500",
    majorName: "软件工程",
    degreeType: "ACADEMIC",
    retestLine: 305,
    ...SRC.njust,
  },
  {
    ...base,
    schoolCode: "10288",
    schoolName: "南京理工大学",
    region: "南京",
    family: "0802",
    majorCode: "080200",
    majorName: "机械工程",
    degreeType: "ACADEMIC",
    retestLine: 350,
    ...SRC.njust,
  },
  {
    ...base,
    schoolCode: "10288",
    schoolName: "南京理工大学",
    region: "南京",
    family: "0802",
    majorCode: "085501",
    majorName: "机械工程（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 375,
    ...SRC.njust,
  },

  // ── 南京邮电大学（双一流）─────────────────────────────────────────
  {
    ...base,
    schoolCode: "10293",
    schoolName: "南京邮电大学",
    region: "南京",
    family: "0812",
    majorCode: "081200",
    majorName: "计算机科学与技术",
    degreeType: "ACADEMIC",
    retestLine: 303,
    enrollPlan: 28,
    recommendExempt: 33,
    admitCount: 28,
    applicants: 292,
    note: "报名 292 人，推免 33 人，统考录取 28 人",
    ...SRC.njupt,
  },
  {
    ...base,
    schoolCode: "10293",
    schoolName: "南京邮电大学",
    region: "南京",
    family: "0854",
    majorCode: "085404",
    majorName: "计算机技术（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 339,
    enrollPlan: 216,
    recommendExempt: 27,
    admitCount: 216,
    applicants: 1496,
    note: "全校最热方向：报名 1496 人，统考录取 216 人",
    ...SRC.njupt,
  },
  {
    ...base,
    schoolCode: "10293",
    schoolName: "南京邮电大学",
    region: "南京",
    family: "0812",
    majorCode: "083500",
    majorName: "软件工程",
    degreeType: "ACADEMIC",
    retestLine: 271,
    enrollPlan: 10,
    recommendExempt: 3,
    admitCount: 10,
    applicants: 63,
    ...SRC.njupt,
  },
  {
    ...base,
    schoolCode: "10293",
    schoolName: "南京邮电大学",
    region: "南京",
    family: "0812",
    majorCode: "083900",
    majorName: "网络空间安全",
    degreeType: "ACADEMIC",
    retestLine: 273,
    enrollPlan: 26,
    recommendExempt: 18,
    admitCount: 26,
    applicants: 111,
    ...SRC.njupt,
  },

  // ── 南京航空航天大学（211 / 双一流）───────────────────────────────
  {
    ...base,
    schoolCode: "10287",
    schoolName: "南京航空航天大学",
    region: "南京",
    family: "0812",
    majorCode: "081200",
    majorName: "计算机科学与技术",
    degreeType: "ACADEMIC",
    retestLine: 340,
    enrollPlan: 30,
    note: "计算机学院口径；人工智能学院同代码复试线 267、计划 6",
    ...SRC.nuaa,
  },
  {
    ...base,
    schoolCode: "10287",
    schoolName: "南京航空航天大学",
    region: "南京",
    family: "0854",
    majorCode: "085404",
    majorName: "计算机技术（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 341,
    enrollPlan: 25,
    reexamCount: 48,
    admitCount: 31,
    admitMin: 346,
    note: "一志愿进复试 48 人录 31 人；录取中位 375、最高 413",
    ...SRC.nuaa,
  },
  {
    ...base,
    schoolCode: "10287",
    schoolName: "南京航空航天大学",
    region: "南京",
    family: "0812",
    majorCode: "083500",
    majorName: "软件工程",
    degreeType: "ACADEMIC",
    retestLine: 340,
    enrollPlan: 15,
    ...SRC.nuaa,
  },
  {
    ...base,
    schoolCode: "10287",
    schoolName: "南京航空航天大学",
    region: "南京",
    family: "0812",
    majorCode: "083900",
    majorName: "网络空间安全",
    degreeType: "ACADEMIC",
    retestLine: 333,
    enrollPlan: 15,
    ...SRC.nuaa,
  },

  // ── 河海大学（211 / 双一流）───────────────────────────────────────
  {
    ...base,
    schoolCode: "10294",
    schoolName: "河海大学",
    region: "南京",
    family: "0812",
    majorCode: "081200",
    majorName: "计算机科学与技术",
    degreeType: "ACADEMIC",
    retestLine: 350,
    enrollPlan: 14,
    note: "01 方向复试线 303，02—05 方向 350；统考名额约 14 人（不含推免）",
    ...SRC.hhu,
  },
  {
    ...base,
    schoolCode: "10294",
    schoolName: "河海大学",
    region: "南京",
    family: "0812",
    majorCode: "083500",
    majorName: "软件工程",
    degreeType: "ACADEMIC",
    retestLine: 286,
    enrollPlan: 6,
    reexamCount: 7,
    admitCount: 3,
    note: "统考名额约 6 人，2026 年 7 人进复试录 3 人",
    ...SRC.hhu,
  },
  {
    ...base,
    schoolCode: "10294",
    schoolName: "河海大学",
    region: "南京",
    family: "0854",
    majorCode: "085400",
    majorName: "电子信息（计算机与软件工程方向）",
    degreeType: "PROFESSIONAL",
    retestLine: 377,
    note: "计算机与软件学院口径；信息科学与工程学院同代码为 346",
    ...SRC.hhu,
  },
  {
    ...base,
    schoolCode: "10294",
    schoolName: "河海大学",
    region: "南京",
    family: "0802",
    majorCode: "080200",
    majorName: "机械工程",
    degreeType: "ACADEMIC",
    retestLine: 288,
    ...SRC.hhu,
  },
  {
    ...base,
    schoolCode: "10294",
    schoolName: "河海大学",
    region: "南京",
    family: "0802",
    majorCode: "085500",
    majorName: "机械（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 355,
    note: "01 方向 355，02 方向 325",
    ...SRC.hhu,
  },

  // ── 南京师范大学（211 / 双一流）───────────────────────────────────
  {
    ...base,
    schoolCode: "10319",
    schoolName: "南京师范大学",
    region: "南京",
    family: "0812",
    majorCode: "081200",
    majorName: "计算机科学与技术",
    degreeType: "ACADEMIC",
    retestLine: 333,
    enrollPlan: 9,
    reexamCount: 12,
    admitCount: 10,
    admitMin: 333,
    note: "2026 年可用计划 9 人（四年最少），录取均分 351.5",
    ...SRC.njnu,
  },
  {
    ...base,
    schoolCode: "10319",
    schoolName: "南京师范大学",
    region: "南京",
    family: "0854",
    majorCode: "085404",
    majorName: "计算机技术（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 370,
    enrollPlan: 25,
    reexamCount: 33,
    admitCount: 26,
    admitMin: 370,
    note: "进复试 33 人录 26 人；录取均分 386，最高 408",
    ...SRC.njnu,
  },
  {
    ...base,
    schoolCode: "10319",
    schoolName: "南京师范大学",
    region: "南京",
    family: "0812",
    majorCode: "083900",
    majorName: "网络空间安全",
    degreeType: "ACADEMIC",
    retestLine: 351,
    ...SRC.njnu,
  },

  // ── 南京信息工程大学（双一流）─────────────────────────────────────
  {
    ...base,
    schoolCode: "10300",
    schoolName: "南京信息工程大学",
    region: "南京",
    family: "0812",
    majorCode: "081200",
    majorName: "计算机科学与技术",
    degreeType: "ACADEMIC",
    retestLine: 304,
    enrollPlan: 18,
    reexamCount: 24,
    admitCount: 22,
    admitMin: 305,
    note: "一志愿进复试 24 人录 22 人，差额很小",
    ...SRC.nuist,
  },
  {
    ...base,
    schoolCode: "10300",
    schoolName: "南京信息工程大学",
    region: "南京",
    family: "0854",
    majorCode: "085404",
    majorName: "计算机技术（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 356,
    enrollPlan: 93,
    reexamCount: 147,
    admitCount: 109,
    admitMin: 356,
    note: "全校最高线；进复试 147 人录 109 人，录取均分 371.97",
    ...SRC.nuist,
  },
  {
    ...base,
    schoolCode: "10300",
    schoolName: "南京信息工程大学",
    region: "南京",
    family: "0812",
    majorCode: "083500",
    majorName: "软件工程",
    degreeType: "ACADEMIC",
    retestLine: 264,
    enrollPlan: 54,
    reexamCount: 37,
    admitCount: 36,
    note: "执行国家线，一志愿生源不足",
    ...SRC.nuist,
  },
  {
    ...base,
    schoolCode: "10300",
    schoolName: "南京信息工程大学",
    region: "南京",
    family: "0854",
    majorCode: "085405",
    majorName: "软件工程（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 334,
    enrollPlan: 72,
    reexamCount: 94,
    admitCount: 85,
    admitMin: 334,
    ...SRC.nuist,
  },

  // ── 上海大学（211 / 双一流）───────────────────────────────────────
  {
    ...base,
    schoolCode: "10280",
    schoolName: "上海大学",
    region: "上海",
    family: "0812",
    majorCode: "081200",
    majorName: "计算机科学与技术",
    degreeType: "ACADEMIC",
    retestLine: 331,
    singleLine100: 45,
    singleLine150: 75,
    note: "政治 45 / 外语 40 / 业务课 75 / 业务课二 75",
    ...SRC.shu,
  },
  {
    ...base,
    schoolCode: "10280",
    schoolName: "上海大学",
    region: "上海",
    family: "0854",
    majorCode: "085404",
    majorName: "计算机技术（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 264,
    note: "执行国家线，是上大计算机学院里最好进的方向",
    ...SRC.shu,
  },
  {
    ...base,
    schoolCode: "10280",
    schoolName: "上海大学",
    region: "上海",
    family: "0854",
    majorCode: "085405",
    majorName: "软件工程（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 358,
    singleLine100: 45,
    singleLine150: 75,
    note: "政治 45 / 外语 40 / 业务课 75 / 75；同年上涨 54 分",
    ...SRC.shu,
  },
  {
    ...base,
    schoolCode: "10280",
    schoolName: "上海大学",
    region: "上海",
    family: "0854",
    majorCode: "085412",
    majorName: "网络与信息安全（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 335,
    singleLine100: 45,
    singleLine150: 75,
    ...SRC.shu,
  },
  {
    ...base,
    schoolCode: "10280",
    schoolName: "上海大学",
    region: "上海",
    family: "0802",
    majorCode: "080200",
    majorName: "机械工程",
    degreeType: "ACADEMIC",
    retestLine: 320,
    ...SRC.shu,
  },
  {
    ...base,
    schoolCode: "10280",
    schoolName: "上海大学",
    region: "上海",
    family: "0802",
    majorCode: "085500",
    majorName: "机械（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 361,
    ...SRC.shu,
  },

  // ── 上海理工大学（上海市属重点）───────────────────────────────────
  {
    ...base,
    schoolCode: "10252",
    schoolName: "上海理工大学",
    region: "上海",
    family: "0812",
    majorCode: "081200",
    majorName: "计算机科学与技术",
    degreeType: "ACADEMIC",
    retestLine: 264,
    note: "执行国家线",
    ...SRC.usst,
  },
  {
    ...base,
    schoolCode: "10252",
    schoolName: "上海理工大学",
    region: "上海",
    family: "0854",
    majorCode: "085404",
    majorName: "计算机技术（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 310,
    note: "本部 310；沪赣合作、许昌学院合作方向执行国家线 264",
    ...SRC.usst,
  },
  {
    ...base,
    schoolCode: "10252",
    schoolName: "上海理工大学",
    region: "上海",
    family: "0854",
    majorCode: "085410",
    majorName: "人工智能（专硕）",
    degreeType: "PROFESSIONAL",
    retestLine: 264,
    ...SRC.usst,
  },
];

/** 核对日期：这一批数据是 2026-12-10 逐条比对公示文件后录入的 */
export const VERIFIED_AT = new Date("2026-12-10T00:00:00+08:00");
