import {
  PrismaClient,
  ConfirmerRole,
  DegreeType,
  GoalStatus,
  PlanTier,
  ResourceKind,
  TaskKind,
  TaskStatus,
  type Prisma,
} from "@prisma/client";
import { buildPlan } from "../lib/rules/plan";
import { tasksForPlan } from "../lib/rules/tasks";
import { buildCard, cardSummary } from "../lib/rules/card";

const prisma = new PrismaClient();

/**
 * 种子数据说明（答辩会被问）：
 *   1. 院校分数是人工整理的「演示样例」，不是实时抓取；sourceUrl 指向学校研招网首页，
 *      verifiedAt 留空表示未逐条核对，界面上会显示「待核对」。
 *   2. 信息广场的链接指向主办方官网，不指向具体通知页——通知页会失效，官网不会。
 *   3. 资料库 12 篇为公共课 + 数据结构，内容是复习方法，不含押题与院校分数。
 */

const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(23, 59, 59, 0);
  return d;
};

const SCHOOLS = [
  { code: "10288", name: "南京理工大学", region: "南京", base: 340, apps: 620, admits: 78, site: "https://www.njust.edu.cn" },
  { code: "10293", name: "南京邮电大学", region: "南京", base: 325, apps: 700, admits: 95, site: "https://www.njupt.edu.cn" },
  { code: "10300", name: "南京信息工程大学", region: "南京", base: 315, apps: 520, admits: 80, site: "https://www.nuist.edu.cn" },
  { code: "10291", name: "南京工业大学", region: "南京", base: 305, apps: 420, admits: 70, site: "https://www.njtech.edu.cn" },
  { code: "10299", name: "江苏大学", region: "镇江", base: 295, apps: 380, admits: 85, site: "https://www.ujs.edu.cn" },
  { code: "11117", name: "扬州大学", region: "扬州", base: 290, apps: 300, admits: 70, site: "https://www.yzu.edu.cn" },
  { code: "10304", name: "南通大学", region: "南通", base: 283, apps: 220, admits: 55, site: "https://www.ntu.edu.cn" },
  { code: "10292", name: "常州大学", region: "常州", base: 280, apps: 180, admits: 50, site: "https://www.cczu.edu.cn" },
  { code: "10285", name: "苏州大学", region: "苏州", base: 335, apps: 560, admits: 72, site: "https://www.suda.edu.cn" },
  { code: "10295", name: "江南大学", region: "无锡", base: 325, apps: 480, admits: 68, site: "https://www.jiangnan.edu.cn" },
  { code: "10336", name: "杭州电子科技大学", region: "杭州", base: 320, apps: 610, admits: 90, site: "https://www.hdu.edu.cn" },
  { code: "10337", name: "浙江工业大学", region: "杭州", base: 310, apps: 520, admits: 85, site: "https://www.zjut.edu.cn" },
  { code: "10359", name: "合肥工业大学", region: "合肥", base: 330, apps: 580, admits: 80, site: "https://www.hfut.edu.cn" },
  { code: "10357", name: "安徽大学", region: "合肥", base: 305, apps: 470, admits: 90, site: "https://www.ahu.edu.cn" },
  { code: "10403", name: "南昌大学", region: "南昌", base: 300, apps: 500, admits: 95, site: "https://www.ncu.edu.cn" },
  { code: "10290", name: "中国矿业大学", region: "徐州", base: 290, apps: 400, admits: 88, site: "https://www.cumt.edu.cn" },
  { code: "10386", name: "福州大学", region: "福州", base: 315, apps: 460, admits: 76, site: "https://www.fzu.edu.cn" },
  { code: "11287", name: "南京审计大学", region: "南京", base: 283, apps: 200, admits: 45, site: "https://www.nau.edu.cn" },
  // 南京补足到 13 所：保证「冲稳保各 3 所」在单城市筛选下也成立（estScore≈307 时三档都有货）
  { code: "10294", name: "河海大学", region: "南京", base: 330, apps: 560, admits: 82, site: "https://www.hhu.edu.cn" },
  { code: "10319", name: "南京师范大学", region: "南京", base: 318, apps: 610, admits: 90, site: "https://www.njnu.edu.cn" },
  { code: "10316", name: "中国药科大学", region: "南京", base: 308, apps: 340, admits: 62, site: "https://www.cpu.edu.cn" },
  { code: "10307", name: "南京农业大学", region: "南京", base: 302, apps: 380, admits: 75, site: "https://www.njau.edu.cn" },
  { code: "10327", name: "南京财经大学", region: "南京", base: 296, apps: 260, admits: 55, site: "https://www.nufe.edu.cn" },
  { code: "10298", name: "南京林业大学", region: "南京", base: 290, apps: 240, admits: 58, site: "https://www.njfu.edu.cn" },
  { code: "10315", name: "南京中医药大学", region: "南京", base: 286, apps: 220, admits: 50, site: "https://www.njucm.edu.cn" },
  { code: "11276", name: "南京工程学院", region: "南京", base: 279, apps: 160, admits: 48, site: "https://www.njit.edu.cn" },
  // 上海补到 9 所：长三角是常见目标地区，且保证 302 分左右三档各满 3 所
  { code: "10251", name: "华东理工大学", region: "上海", base: 330, apps: 560, admits: 80, site: "https://www.ecust.edu.cn" },
  { code: "10280", name: "上海大学", region: "上海", base: 325, apps: 640, admits: 88, site: "https://www.shu.edu.cn" },
  { code: "10255", name: "东华大学", region: "上海", base: 320, apps: 420, admits: 72, site: "https://www.dhu.edu.cn" },
  { code: "10252", name: "上海理工大学", region: "上海", base: 310, apps: 450, admits: 75, site: "https://www.usst.edu.cn" },
  { code: "10278", name: "上海师范大学", region: "上海", base: 300, apps: 520, admits: 85, site: "https://www.shnu.edu.cn" },
  { code: "10254", name: "上海海事大学", region: "上海", base: 305, apps: 300, admits: 70, site: "https://www.shmtu.edu.cn" },
  { code: "10264", name: "上海海洋大学", region: "上海", base: 288, apps: 260, admits: 60, site: "https://www.shou.edu.cn" },
  { code: "10256", name: "上海电力大学", region: "上海", base: 285, apps: 230, admits: 55, site: "https://www.shiep.edu.cn" },
  { code: "10856", name: "上海工程技术大学", region: "上海", base: 284, apps: 240, admits: 58, site: "https://www.sues.edu.cn" },
  // 985 梯队：没有这一段，「冲」档永远是空的（最高线 340 < 估分 330 时算不出 REACH）。
  // 分数线按自划线院校近年公开复试基本线的量级取值，verifiedAt 仍为 null（待人工核实）。
  { code: "10284", name: "南京大学", region: "南京", base: 375, apps: 1180, admits: 62, site: "https://www.nju.edu.cn" },
  { code: "10286", name: "东南大学", region: "南京", base: 355, apps: 980, admits: 88, site: "https://www.seu.edu.cn" },
  { code: "10246", name: "复旦大学", region: "上海", base: 370, apps: 1320, admits: 55, site: "https://www.fudan.edu.cn" },
  { code: "10248", name: "上海交通大学", region: "上海", base: 380, apps: 1450, admits: 58, site: "https://www.sjtu.edu.cn" },
  { code: "10247", name: "同济大学", region: "上海", base: 350, apps: 1020, admits: 76, site: "https://www.tongji.edu.cn" },
  { code: "10269", name: "华东师范大学", region: "上海", base: 345, apps: 860, admits: 84, site: "https://www.ecnu.edu.cn" },
  { code: "10335", name: "浙江大学", region: "杭州", base: 380, apps: 1560, admits: 66, site: "https://www.zju.edu.cn" },
  { code: "10358", name: "中国科学技术大学", region: "合肥", base: 370, apps: 1240, admits: 60, site: "https://www.ustc.edu.cn" },
];

const MAJORS = [
  { code: "0812", name: "计算机科学与技术", lineDelta: 0, admitFactor: 1, appFactor: 1 },
  { code: "0854", name: "电子信息", lineDelta: -15, admitFactor: 1.6, appFactor: 1.5 },
  { code: "0802", name: "机械工程", lineDelta: -30, admitFactor: 1.15, appFactor: 0.7 },
];

async function seedBenchmarks() {
  const years = [2024, 2025, 2026];
  const rows: Prisma.BenchmarkCreateManyInput[] = [];

  for (const s of SCHOOLS) {
    for (const m of MAJORS) {
      years.forEach((year, idx) => {
        const line = s.base + m.lineDelta - (years.length - 1 - idx) * 6;
        const admits = Math.round(s.admits * m.admitFactor);
        const applicants = Math.round(s.apps * m.appFactor);
        rows.push({
          schoolCode: s.code,
          schoolName: s.name,
          majorCode: m.code,
          majorName: m.name,
          degreeType: m.code === "0854" ? DegreeType.PROFESSIONAL : DegreeType.ACADEMIC,
          year,
          region: s.region,
          retestLine: line,
          admitMin: line + 4,
          admitMax: line + 42,
          applicants,
          admits,
          sourceUrl: s.site,
          verifiedAt: null,
        });
      });
    }
  }

  await prisma.benchmark.createMany({ data: rows });
  return rows.length;
}

async function seedResources() {
  const items: {
    kind: ResourceKind;
    title: string;
    organizer: string;
    deadline: Date | null;
    startAt: Date | null;
    url: string;
    tags: string[];
    majorCodes: string[];
    region: string | null;
  }[] = [
    { kind: "COMPETITION", title: "全国大学生数学建模竞赛", organizer: "中国工业与应用数学学会", deadline: inDays(21), startAt: inDays(60), url: "https://www.mcm.edu.cn", tags: ["数学", "团队", "国赛"], majorCodes: [], region: "全国" },
    { kind: "COMPETITION", title: "全国大学生电子设计竞赛", organizer: "教育部高教司", deadline: inDays(45), startAt: inDays(90), url: "https://www.nuedc-training.com.cn", tags: ["电子", "硬件", "团队"], majorCodes: ["0854", "0802"], region: "全国" },
    { kind: "COMPETITION", title: "蓝桥杯全国软件和信息技术专业人才大赛", organizer: "工信部人才交流中心", deadline: inDays(12), startAt: inDays(40), url: "https://dasai.lanqiao.cn", tags: ["算法", "个人赛", "证书"], majorCodes: ["0812", "0854"], region: "全国" },
    { kind: "COMPETITION", title: "中国国际大学生创新大赛（大创）", organizer: "教育部", deadline: inDays(35), startAt: inDays(80), url: "https://cy.ncss.cn", tags: ["创新创业", "团队", "保研加分"], majorCodes: [], region: "全国" },
    { kind: "COMPETITION", title: "“挑战杯”全国大学生课外学术科技作品竞赛", organizer: "共青团中央", deadline: inDays(60), startAt: inDays(120), url: "https://www.tiaozhanbei.net", tags: ["科研", "团队", "两年一届"], majorCodes: [], region: "全国" },
    { kind: "COMPETITION", title: "中国大学生计算机设计大赛", organizer: "教育部高校计算机类专业教指委", deadline: inDays(28), startAt: inDays(70), url: "https://jsjds.blcu.edu.cn", tags: ["作品赛", "团队"], majorCodes: ["0812", "0854"], region: "全国" },
    { kind: "COMPETITION", title: "全国大学生数学竞赛（非数学类）", organizer: "中国数学会", deadline: inDays(18), startAt: inDays(50), url: "https://www.cmathc.cn", tags: ["数学", "个人赛"], majorCodes: [], region: "全国" },
    { kind: "COMPETITION", title: "“外研社·国才杯”英语演讲/写作大赛", organizer: "外语教学与研究出版社", deadline: inDays(9), startAt: inDays(30), url: "https://uchallenge.unipus.cn", tags: ["英语", "个人赛"], majorCodes: [], region: "全国" },
    { kind: "COMPETITION", title: "中国大学生服务外包创新创业大赛", organizer: "教育部等", deadline: inDays(52), startAt: inDays(100), url: "https://www.fwwb.org.cn", tags: ["软件", "团队", "企业命题"], majorCodes: ["0812", "0854"], region: "全国" },
    { kind: "COMPETITION", title: "全国大学生机器人大赛 RoboMaster", organizer: "大疆创新", deadline: inDays(75), startAt: inDays(160), url: "https://www.robomaster.com", tags: ["机器人", "硬件", "团队"], majorCodes: ["0802", "0854"], region: "全国" },
    { kind: "COMPETITION", title: "江苏省大学生程序设计竞赛", organizer: "江苏省计算机学会", deadline: inDays(30), startAt: inDays(65), url: "https://jscpc.org.cn", tags: ["算法", "团队", "省赛"], majorCodes: ["0812"], region: "南京" },
    { kind: "COMPETITION", title: "长三角高校数学建模联赛", organizer: "长三角高校数学建模联盟", deadline: inDays(-6), startAt: inDays(20), url: "https://www.mcm.edu.cn", tags: ["数学", "区域赛"], majorCodes: [], region: "上海" },

    { kind: "RESEARCH", title: "国家级大学生创新创业训练计划（国创）", organizer: "教育部", deadline: inDays(40), startAt: inDays(90), url: "https://cy.ncss.cn", tags: ["科研", "有经费", "可结项"], majorCodes: [], region: "全国" },
    { kind: "RESEARCH", title: "模式识别实验室：本科生科研助理招募", organizer: "南京理工大学计算机学院", deadline: inDays(10), startAt: inDays(25), url: "https://www.njust.edu.cn", tags: ["进组", "文献", "有导师"], majorCodes: ["0812", "0854"], region: "南京" },
    { kind: "RESEARCH", title: "智能制造课题组：开放课题（本科可参与）", organizer: "南京工业大学机械学院", deadline: inDays(16), startAt: inDays(45), url: "https://www.njtech.edu.cn", tags: ["机械", "实验", "有导师"], majorCodes: ["0802"], region: "南京" },
    { kind: "RESEARCH", title: "通信与信息系统实验室开放日", organizer: "南京邮电大学", deadline: inDays(7), startAt: inDays(14), url: "https://www.njupt.edu.cn", tags: ["参观", "进组前必看"], majorCodes: ["0854"], region: "南京" },
    { kind: "RESEARCH", title: "暑期科研训练营（人工智能方向）", organizer: "杭州电子科技大学", deadline: inDays(50), startAt: inDays(120), url: "https://www.hdu.edu.cn", tags: ["暑期", "有证书"], majorCodes: ["0812"], region: "杭州" },
    { kind: "RESEARCH", title: "本科生学术论文写作工作坊", organizer: "江南大学", deadline: inDays(24), startAt: inDays(60), url: "https://www.jiangnan.edu.cn", tags: ["论文", "写作", "线上"], majorCodes: [], region: "线上" },
    { kind: "RESEARCH", title: "数据科学实验室：标注与清洗岗位（兼职）", organizer: "苏州大学", deadline: null, startAt: null, url: "https://www.suda.edu.cn", tags: ["兼职", "数据", "长期"], majorCodes: ["0812", "0854"], region: "苏州" },
    { kind: "RESEARCH", title: "智能控制课题组：大一可参与的横向项目", organizer: "江苏大学", deadline: inDays(-2), startAt: inDays(10), url: "https://www.ujs.edu.cn", tags: ["控制", "实验"], majorCodes: ["0854", "0802"], region: "镇江" },

    { kind: "INTERNSHIP", title: "软件测试实习生（寒假，可远程）", organizer: "南京某软件园企业", deadline: inDays(11), startAt: inDays(30), url: "https://www.njtech.edu.cn", tags: ["实习", "远程", "有证明"], majorCodes: ["0812", "0854"], region: "南京" },
    { kind: "INTERNSHIP", title: "数据分析实习生（每周 3 天）", organizer: "杭州某电商公司", deadline: inDays(20), startAt: inDays(40), url: "https://www.hdu.edu.cn", tags: ["实习", "数据", "SQL"], majorCodes: ["0812"], region: "杭州" },
    { kind: "INTERNSHIP", title: "硬件测试实习生", organizer: "苏州某电子企业", deadline: inDays(26), startAt: inDays(55), url: "https://www.suda.edu.cn", tags: ["实习", "硬件", "有师傅带"], majorCodes: ["0854"], region: "苏州" },
    { kind: "INTERNSHIP", title: "机械工艺实习生（暑期）", organizer: "常州某装备制造企业", deadline: inDays(38), startAt: inDays(90), url: "https://www.cczu.edu.cn", tags: ["实习", "工艺", "包住"], majorCodes: ["0802"], region: "常州" },
    { kind: "INTERNSHIP", title: "算法实习生（需先过机试）", organizer: "上海某 AI 公司", deadline: inDays(15), startAt: inDays(35), url: "https://www.usst.edu.cn", tags: ["实习", "算法", "转正机会"], majorCodes: ["0812"], region: "上海" },
    { kind: "INTERNSHIP", title: "国企暑期实习（信息化岗）", organizer: "南京某国企", deadline: inDays(33), startAt: inDays(100), url: "https://www.nau.edu.cn", tags: ["实习", "国企", "稳定"], majorCodes: ["0812", "0854"], region: "南京" },
    { kind: "INTERNSHIP", title: "科研助理（协助整理实验数据）", organizer: "合肥某高校课题组", deadline: inDays(5), startAt: inDays(18), url: "https://www.hfut.edu.cn", tags: ["实习", "科研", "可写进经历卡"], majorCodes: ["0802", "0854"], region: "合肥" },
    { kind: "INTERNSHIP", title: "前端开发实习生（远程，按项目结）", organizer: "武汉某创业团队", deadline: inDays(42), startAt: inDays(70), url: "https://www.ncu.edu.cn", tags: ["实习", "远程", "项目制"], majorCodes: ["0812"], region: "线上" },
    { kind: "INTERNSHIP", title: "工厂数字化改造实习生", organizer: "无锡某制造企业", deadline: inDays(-10), startAt: inDays(5), url: "https://www.jiangnan.edu.cn", tags: ["实习", "制造", "已截止"], majorCodes: ["0802"], region: "无锡" },
    { kind: "INTERNSHIP", title: "嵌入式开发实习生（可转正）", organizer: "南京某智能硬件公司", deadline: inDays(23), startAt: inDays(45), url: "https://www.njust.edu.cn", tags: ["实习", "嵌入式", "有证明"], majorCodes: ["0854", "0802"], region: "南京" },
  ];

  await prisma.resource.createMany({
    data: items.map((r) => ({ ...r, source: "manual" })),
  });
  return items.length;
}

type Doc = { title: string; subject: string; majorCode: string; sourceUrl?: string; chunks: string[] };

const DOCS: Doc[] = [
  {
    title: "数学一 / 二 / 三怎么选，考什么",
    subject: "MATH",
    majorCode: "0812",
    chunks: [
      "数学一覆盖高等数学、线性代数、概率论与数理统计，满分 150 分，是工学学硕与部分专硕的默认选择。数学二不考概率论，高数部分也不考级数、曲线曲面积分等内容，适合部分专硕与轻工类。数学三面向经济学、管理学，高数难度略低但概率统计占比更高。选错卷种是最贵的错误：复习三个月才发现不考概率论，等于白学。",
      "判断方法只有一条：看你目标院校专业的招生目录，目录里写「301 数学（一）」就是数一，写「302」是数二，「303」是数三。不要听学长口口相传，也不要按本科教材判断。同一所学校不同专业可能考不同卷种，必须以当年招生目录为准。",
      "工学门类里，计算机、电子、通信、机械的学硕绝大多数考数一；电子信息、机械的专硕多数也考数一，但部分学校专硕考数二。查不到就打电话问研招办，一句话的事，比猜一个月强。",
    ],
  },
  {
    title: "高数第一轮怎么过（3—6 月）",
    subject: "MATH",
    majorCode: "0812",
    chunks: [
      "第一轮的目标不是全会，而是「知道每一章在问什么」。用一本主流复习全书配基础课视频，按章节推进：极限与连续、一元微分、一元积分、多元微分、重积分、微分方程。每章先看视频再做课后基础题，做题量控制在例题的两倍以内，不要一上来刷 660 或 1000 题。",
      "判断一章过没过，用三个问题自测：这一章的典型题长什么样；解题第一步通常做什么；哪类题我一看就没思路。三个都答得出来，就进下一章；答不出就重做例题，不要靠刷新题掩盖问题。",
      "第一轮最容易犯的错是「视频看得很爽，题不会做」。解决办法是把看视频和做题的时间比控制在 1:1，且做题时关掉答案。错题不抄题，只记三件事：错因、正确思路的第一步、下次遇到什么信号该想到它。",
      "时间安排上，高数占第一轮的 60%，线代 25%，概率 15%（数二不考概率则把时间并进高数）。每天数学不少于 2.5 小时，连续中断超过三天就要重新热身。",
    ],
  },
  {
    title: "线性代数：一条主线串到底",
    subject: "MATH",
    majorCode: "0812",
    chunks: [
      "线代看起来零碎，其实只有一条主线：解方程组。行列式是判断有没有唯一解的工具，矩阵是方程组的写法，秩是「有效方程个数」，特征值与特征向量是「变换下的不变量」，二次型是方程组的几何形状。每学一个新概念，都问一句「它和方程组有什么关系」。",
      "常考的三个动作：求秩、求通解、判断相似对角化。求秩用初等行变换，别背公式；求通解先化行最简再写基础解系；判断对角化看是否有 n 个线性无关的特征向量，实对称矩阵一定可以。",
      "线代不建议自学教材，符号太多容易劝退。跟一门课，把每章的例题亲手推一遍，比看三遍视频有用。冲刺阶段线代的性价比最高：题型固定，两天能捡回来。",
    ],
  },
  {
    title: "概率论：只考数一数三的重点",
    subject: "MATH",
    majorCode: "0854",
    chunks: [
      "概率论的分数集中在三块：随机变量及其分布、数字特征、参数估计。古典概型与条件概率是选择题常客但不难，真正拉开差距的是二维随机变量与卷积公式。",
      "复习顺序建议：先分布（离散：0-1、二项、泊松；连续：均匀、指数、正态），再数字特征（期望、方差、协方差），最后大数定律与中心极限定理（记住结论即可，证明不考）。",
      "常见陷阱：把「不相关」当成「独立」（只有二维正态下二者等价）；求最大似然估计时忘记写似然函数；正态分布标准化时符号写反。这三个坑每年都有人踩。",
    ],
  },
  {
    title: "英语一 / 二的分值与题型差别",
    subject: "ENGLISH",
    majorCode: "0812",
    chunks: [
      "英语一与英语二最大的差别在阅读和翻译。英语一阅读 Part A 四篇文章二十题共 40 分，Part B 新题型 10 分，Part C 英译汉 10 分，翻译是五个长难句。英语二阅读 Part A 同样 40 分，但 Part B 是匹配或小标题，翻译是整段英译汉 15 分。",
      "作文都是 30 分：小作文 10 分（书信、通知），大作文 20 分（英语一图画，英语二图表）。完形填空都是 10 分，性价比低，放到最后做。",
      "学硕普遍考英语一，专硕多数考英语二，但也有学校专硕要求英语一。同样以招生目录为准。英语二不能简单理解为「英语一降难度」：图表作文的模板与图画作文完全不同，别用错。",
    ],
  },
  {
    title: "单词与长难句：前三个月只做两件事",
    subject: "ENGLISH",
    majorCode: "0812",
    chunks: [
      "前三个月不要碰真题套卷，只做两件事：背单词、拆长难句。单词每天 100 个新词 + 复习前一天的，用 App 比用书好，因为能自动安排复习。判断标准不是「背过」，而是「在句子里认出来」。",
      "长难句每天拆三句，来源用真题阅读。拆的方法是：找主句的谓语动词 → 划出从句边界 → 标出修饰关系。拆完用自己的话翻译一遍，再对照参考译文，差在哪里就记哪里。",
      "三个月后你应该能做到：一篇 400 词的阅读里，生词不超过 15 个；每个长句能说清主干是什么。做不到就继续，不要急着刷题——刷题只能检验，不能提高。",
    ],
  },
  {
    title: "阅读真题三遍法",
    subject: "ENGLISH",
    majorCode: "0812",
    chunks: [
      "第一遍：限时 18 分钟做完一篇，不对答案，先标记不确定的题。第二遍：不计时，查生词、拆句子，重新做一遍，然后对答案。第三遍：只看错题，回答三个问题——正确答案对应原文哪一句；我选的错项错在哪；出题人用什么词替换了原文。",
      "三遍法的核心是第三遍。多数人做完对完答案就结束，等于只做了「检测」，没做「归因」。把每道错题的错误类型写下来（偷换概念、过度推断、无中生有、正话反说），一个月后你会发现自己只错其中两类。",
      "真题从 2010 年做到最近一年，英语一英语二可以互做。近三年留着模考，不要提前做掉。模拟题不要做，出题逻辑与真题差距太大。",
    ],
  },
  {
    title: "政治什么时候开始：九月还是暑假",
    subject: "POLITICS",
    majorCode: "0812",
    chunks: [
      "多数人九月开始够了。政治 100 分，选择题 50 分、分析题 50 分，拉分主要在选择题。九月开始：九月到十月过一遍马原与毛中特，十一月刷选择题并背史纲时间轴，十二月背分析题。",
      "如果你考数学一且基础薄弱，政治不要提前到暑假——暑假是数学和专业课的黄金期，政治提前学的结果通常是「学了忘」。反过来，如果你不考数学（部分文科专业），暑假开始政治是合理的。",
      "分析题不要自己整理，跟一位老师的押题资料即可。选择题必须刷两遍以上，错题按章节归类。政治的投入产出比在最后一个月最高，别在前面消耗热情。",
    ],
  },
  {
    title: "马原高频原理与选择题陷阱",
    subject: "POLITICS",
    majorCode: "0812",
    chunks: [
      "马原选择题的陷阱集中在「概念替换」。常见几组：实践与认识（实践是认识的基础，认识反作用于实践）；矛盾的主要方面与主要矛盾（前者决定性质，后者决定进程）；量变与质变（量变是质变的必要准备）；必然与偶然（偶然背后有必然）。",
      "做错题时不要只记正确答案，要写出「它把哪个概念换成了哪个」。马原的题干经常用一句古诗或生活现象做引子，考点其实在最后一句的问法上，先看问法再看材料。",
      "分析题答题结构：原理 + 方法论 + 结合材料。只写原理不结合材料，最多一半分；只复述材料不写原理，分数更低。",
    ],
  },
  {
    title: "史纲时间轴怎么记",
    subject: "POLITICS",
    majorCode: "0812",
    chunks: [
      "史纲不要按章节背，按时间轴背。以 1840、1911、1919、1921、1935、1937、1945、1949、1956、1978 这十个节点为骨架，每个节点记三件事：发生了什么、为什么发生、意义是什么。",
      "选择题常考「第一次」：第一次提出反帝反封建纲领、第一次国共合作、第一次提出马克思主义中国化。把这些「第一次」单独列一张表，考前只看这张表。",
      "史纲与分析题的结合点主要在「为什么选择社会主义道路」，答题时把时间轴上的三个转折讲清楚即可，不需要堆砌年份。",
    ],
  },
  {
    title: "408 数据结构章节优先级",
    subject: "DS",
    majorCode: "0812",
    chunks: [
      "408 数据结构 45 分，题型是选择题 + 两道大题（算法设计、综合应用）。优先级排序：线性表与栈队列（基础，必拿）→ 树与二叉树（大题高发）→ 图（最短路径、最小生成树）→ 查找（哈希、B 树）→ 排序（稳定性与复杂度对比）。",
      "时间分配建议：树和图占复习时间的一半。二叉树的遍历、线索二叉树、哈夫曼编码、平衡旋转，这四类必须能手写。图的邻接矩阵与邻接表转换、Dijkstra 与 Floyd 的手算过程，是综合应用题的常客。",
      "算法设计题不要求最优解，先写暴力再优化。评分看的是思路与边界处理，不是代码长度。平时练习就用 C 语言手写，不要用 Python——考场上写不出伪代码是常见失分点。",
    ],
  },
  {
    title: "树与图的常考题型",
    subject: "DS",
    majorCode: "0812",
    chunks: [
      "树的常考五类：已知两种遍历序列还原二叉树；求树高、叶子数、结点数；判断是否为二叉搜索树 / 完全二叉树；哈夫曼树与带权路径长度；平衡二叉树的插入与旋转。每一类都能在真题里找到原型，做完近十年真题即可覆盖。",
      "图的常考四类：邻接矩阵与邻接表的相互转换；DFS / BFS 序列；最小生成树（Prim 与 Kruskal 的手算过程）；最短路径（Dijkstra 的表格法、Floyd 的矩阵迭代）。手算题一定要写出每一步的中间状态，只写答案不给分。",
      "易错点：二叉树遍历的「先序」是根左右，不要写成左根右；Dijkstra 不能处理负权边，题干出现负权就要换 Bellman-Ford；拓扑排序不唯一，答案可能有多组。",
    ],
  },
];

async function seedKb() {
  let chunks = 0;
  for (const d of DOCS) {
    const doc = await prisma.kbDoc.create({
      data: {
        title: d.title,
        subject: d.subject,
        majorCode: d.majorCode,
        sourceUrl: d.sourceUrl ?? null,
        chunkCount: d.chunks.length,
      },
    });
    await prisma.kbChunk.createMany({
      data: d.chunks.map((content, ord) => ({
        docId: doc.id,
        ord,
        content,
        tokens: Math.ceil(content.length / 1.6),
      })),
    });
    chunks += d.chunks.length;
  }
  return { docs: DOCS.length, chunks };
}

const QUIZ = [
  { subject: "MATH", stem: "lim(x→0) sin3x / x 等于多少？", options: ["0", "1", "3", "不存在"], answer: "C", explanation: "sin3x ~ 3x（x→0），所以 sin3x/x → 3。等价无穷小替换要保证乘除关系下使用。" },
  { subject: "MATH", stem: "n 阶方阵 A 可逆的充要条件是？", options: ["A 是实对称矩阵", "|A| ≠ 0", "A 的元素全不为 0", "A 的秩小于 n"], answer: "B", explanation: "行列式非零等价于满秩，等价于可逆。元素是否为零与可逆无关。" },
  { subject: "MATH", stem: "∫ (1/x) dx 在 x > 0 时等于？", options: ["ln x + C", "ln|x| + C", "1/x² + C", "-1/x² + C"], answer: "B", explanation: "标准结果是 ln|x| + C；当限定 x > 0 时可写 ln x + C，但通用写法要带绝对值。" },
  { subject: "MATH", stem: "设 P(A)=0.5，P(B)=0.4，A 与 B 相互独立，则 P(AB) 等于？", options: ["0.9", "0.1", "0.2", "0.45"], answer: "C", explanation: "独立时 P(AB)=P(A)P(B)=0.5×0.4=0.2。若只给 P(A∪B) 才需要加法公式。" },
  { subject: "MATH", stem: "数学二不考下列哪一部分？", options: ["高等数学", "线性代数", "概率论与数理统计", "微分方程"], answer: "C", explanation: "数学二的考试范围是高等数学与线性代数，不考概率论与数理统计。" },
  { subject: "ENGLISH", stem: "The study underscores the importance of early intervention. 句中 underscores 最接近的意思是？", options: ["削弱", "强调", "忽视", "记录"], answer: "B", explanation: "underscore 作动词表示「强调、凸显」，学术文章里高频出现，同义替换常考 stress / highlight。" },
  { subject: "ENGLISH", stem: "英语一阅读 Part A 的分值是？", options: ["4 篇 20 题共 40 分", "4 篇 20 题共 20 分", "3 篇 15 题共 30 分", "5 篇 25 题共 50 分"], answer: "A", explanation: "英语一 Part A 为四篇文章、每篇五题、每题 2 分，共 40 分；Part B 10 分、Part C 10 分。" },
  { subject: "ENGLISH", stem: "\"What matters is not how much you read but how deeply you think.\" 这句话的主语是？", options: ["What matters", "how much you read", "you", "how deeply you think"], answer: "A", explanation: "What matters 是主语从句作主语，is 是系动词，not...but... 连接两个表语从句。" },
  { subject: "POLITICS", stem: "马克思主义认识论认为，认识的基础是？", options: ["理性思维", "实践", "书本知识", "经验积累"], answer: "B", explanation: "实践是认识的基础，决定认识的产生、发展、检验与目的。这是马原分析题的第一原理。" },
  { subject: "POLITICS", stem: "近代中国社会（1840—1949）的主要矛盾是？", options: ["无产阶级与资产阶级的矛盾", "帝国主义与中华民族、封建主义与人民大众的矛盾", "地主阶级与农民阶级的矛盾", "生产力与生产关系的矛盾"], answer: "B", explanation: "近代中国是半殖民地半封建社会，主要矛盾是两对：帝国主义与中华民族、封建主义与人民大众。" },
  { subject: "POLITICS", stem: "新发展理念包括哪五项？", options: ["创新、协调、绿色、开放、共享", "改革、发展、稳定、公平、效率", "富强、民主、文明、和谐、美丽", "科技、教育、人才、创新、开放"], answer: "A", explanation: "新发展理念是创新、协调、绿色、开放、共享；富强民主文明和谐美丽是社会主义现代化强国目标。" },
  { subject: "DS", stem: "栈的基本特点是？", options: ["先进先出", "后进先出", "随机存取", "双端插入"], answer: "B", explanation: "栈是 LIFO（后进先出），队列是 FIFO。双端插入是双端队列的特点。" },
  { subject: "DS", stem: "一棵二叉树中，度为 0 的结点数 n0 与度为 2 的结点数 n2 的关系是？", options: ["n0 = n2", "n0 = n2 + 1", "n0 = n2 - 1", "无法确定"], answer: "B", explanation: "由 n = n0 + n1 + n2 与边数 n - 1 = n1 + 2n2 联立可得 n0 = n2 + 1。" },
  { subject: "DS", stem: "快速排序在什么情况下时间复杂度退化为 O(n²)？", options: ["数据随机排列", "每次划分都极度不平衡", "数据已全部相等且用三路划分", "使用尾递归优化"], answer: "B", explanation: "当每次划分只能分出一个元素（如已有序且取首元素为枢轴）时递归深度为 n，复杂度退化为 O(n²)。" },
];

async function seedQuiz() {
  await prisma.quizItem.createMany({
    data: QUIZ.map((q) => ({
      subject: q.subject,
      majorCode: "0812",
      stem: q.stem,
      options: q.options,
      answer: q.answer,
      explanation: q.explanation,
    })),
  });
  return QUIZ.length;
}

const DEMO_TOKEN = "demo-token-2026";

async function seedDemoStudent() {
  await prisma.student.deleteMany({ where: { token: DEMO_TOKEN } });

  const student = await prisma.student.create({
    data: {
      token: DEMO_TOKEN,
      nickname: "林晓",
      school: "南京理工大学紫金学院",
      majorCode: "0812",
      majorName: "计算机科学与技术",
      grade: 2025,
      gpa: 3.42,
      gpaRank: "12/56",
      region: "南京",
    },
  });

  const goal = await prisma.goal.create({
    data: {
      studentId: student.id,
      majorCode: "0812",
      majorName: "计算机科学与技术",
      degreeType: DegreeType.ACADEMIC,
      examYear: 2028,
      regions: ["南京", "上海"],
      estScore: 330,
      status: GoalStatus.CONFIRMED,
    },
  });

  // 与线上 computeAndSavePlan 用同一套取数口径（专业 + 目标地区），
  // 不要写死学校白名单：写死会让「冲」档永远为空，和线上行为不一致。
  const rows = await prisma.benchmark.findMany({
    where: { majorCode: "0812", region: { in: ["南京", "上海"] } },
  });
  const plan = buildPlan(330, rows.map((r) => ({
    schoolCode: r.schoolCode,
    schoolName: r.schoolName,
    majorCode: r.majorCode,
    majorName: r.majorName,
    year: r.year,
    retestLine: r.retestLine,
    admitMin: r.admitMin,
    admitMax: r.admitMax,
    applicants: r.applicants,
    admits: r.admits,
    sourceUrl: r.sourceUrl,
  })));

  const tierEnum: Record<string, PlanTier> = {
    REACH: PlanTier.REACH,
    MATCH: PlanTier.MATCH,
    SAFE: PlanTier.SAFE,
  };

  const created = [] as { id: string; schoolName: string }[];
  for (const t of ["REACH", "MATCH", "SAFE"] as const) {
    for (const e of plan.tiers[t]) {
      const item = await prisma.planItem.create({
        data: {
          goalId: goal.id,
          schoolCode: e.schoolCode,
          schoolName: e.schoolName,
          majorName: e.majorName,
          tier: tierEnum[e.tier],
          retestLine: e.retestLine,
          admitRatio: e.admitRatio,
          gapScore: e.gapScore,
          gapReason: e.gapReason,
          basis: { estScore: 330, gpa: 3.42, year: e.latestYear },
          sourceRefs: e.sourceRefs,
          isRuleOnly: true,
        },
      });
      created.push({ id: item.id, schoolName: item.schoolName });
    }
  }

  // 任务：前两所目标各 4 条 + 4 条自建，正好 12 条，覆盖四种状态
  const planned = tasksForPlan(
    created.slice(0, 2).map((c, i) => ({
      schoolName: c.schoolName,
      majorName: "计算机科学与技术",
      tier: i === 0 ? ("REACH" as const) : ("MATCH" as const),
      gapScore: -12,
      retestLine: 335,
    })),
    { weeks: 12, gpa: 3.42 },
  );

  const manual = [
    { title: "背完红宝书 Unit 1—5", kind: TaskKind.MATERIAL, priority: 1, dueDate: inDays(6) },
    { title: "把《数据结构》树一章的课后题做完", kind: TaskKind.MATERIAL, priority: 1, dueDate: inDays(9) },
    { title: "整理课程设计报告，作为第一份交付物", kind: TaskKind.RESEARCH, priority: 2, dueDate: inDays(3) },
    { title: "找王老师聊一次，确认能不能进课题组", kind: TaskKind.RESEARCH, priority: 1, dueDate: inDays(12) },
  ];

  const statuses: TaskStatus[] = [
    TaskStatus.DONE, TaskStatus.DONE, TaskStatus.DOING, TaskStatus.TODO,
    TaskStatus.DONE, TaskStatus.DOING, TaskStatus.SKIPPED, TaskStatus.TODO,
  ];

  const tasks = [];
  for (let i = 0; i < planned.length; i++) {
    const p = planned[i];
    tasks.push(
      await prisma.task.create({
        data: {
          studentId: student.id,
          goalId: goal.id,
          planItemId: created[Math.floor(i / 4)]?.id ?? null,
          title: p.title,
          detail: p.detail,
          kind: p.kind as TaskKind,
          priority: p.priority,
          dueDate: p.dueDate,
          status: statuses[i] ?? TaskStatus.TODO,
          completedAt: (statuses[i] ?? TaskStatus.TODO) === TaskStatus.DONE ? inDays(-2) : null,
        },
      }),
    );
  }
  for (const m of manual) {
    tasks.push(
      await prisma.task.create({
        data: {
          studentId: student.id,
          goalId: goal.id,
          title: m.title,
          kind: m.kind,
          priority: m.priority,
          dueDate: m.dueDate,
          status: TaskStatus.TODO,
        },
      }),
    );
  }

  // 进度留痕
  await prisma.taskLog.createMany({
    data: [
      { taskId: tasks[0].id, note: "论文初稿写完，交给王老师看了", minutes: 180 },
      { taskId: tasks[2].id, note: "做了 2019 年真题，错在级数", minutes: 90 },
      { taskId: tasks[4].id, note: "数模校赛论文定稿", minutes: 240 },
    ],
  });

  // 两条完整记录：交付物 + 对方确认（这是经历卡的原料）
  const d1 = await prisma.deliverable.create({
    data: {
      taskId: tasks[0].id,
      kind: "报告",
      title: "数模校赛论文（初稿）",
      fileUrl: null,
    },
  });
  await prisma.evidence.create({
    data: {
      deliverableId: d1.id,
      confirmerName: "王建国",
      confirmerRole: ConfirmerRole.MENTOR,
      confirmerContact: "wangjg@njust.edu.cn",
      remark: "论文结构与模型部分由该生独立完成",
    },
  });

  const d2 = await prisma.deliverable.create({
    data: {
      taskId: tasks[4].id,
      kind: "论文",
      title: "课程设计：校园二手交易平台设计文档",
      fileUrl: null,
    },
  });
  await prisma.evidence.create({
    data: {
      deliverableId: d2.id,
      confirmerName: "李敏",
      confirmerRole: ConfirmerRole.TEACHER,
      confirmerContact: "limin@njust.edu.cn",
      remark: "课程设计评分 92，文档与代码均为本人完成",
    },
  });

  // 一条只交了成果、还没人确认的任务，用来演示 skipped
  const d3 = await prisma.deliverable.create({
    data: {
      taskId: tasks[2].id,
      kind: "代码",
      title: "级数错题整理（Excel）",
      fileUrl: null,
    },
  });
  void d3;

  // 预生成一张经历卡：公开分享页（/card/xxx）一进来就有东西看，
  // 不必现场点「生成」才有内容。生成逻辑与接口完全同源（buildCard），不另写一套。
  const doneTasks = await prisma.task.findMany({
    where: { studentId: student.id, status: TaskStatus.DONE },
    include: { deliverables: { include: { evidences: { orderBy: { confirmedAt: "asc" } } } } },
    orderBy: { completedAt: "desc" },
  });
  const { items: cardItems, skipped: cardSkipped } = buildCard(
    doneTasks.map((t) => ({
      id: t.id,
      title: t.title,
      kind: t.kind,
      completedAt: t.completedAt,
      deliverables: t.deliverables.map((d) => ({
        id: d.id,
        title: d.title,
        kind: d.kind,
        evidences: d.evidences.map((e) => ({
          confirmerName: e.confirmerName,
          confirmerRole: e.confirmerRole,
          confirmedAt: e.confirmedAt,
        })),
      })),
    })),
  );
  const card = await prisma.experienceCard.create({
    data: {
      studentId: student.id,
      title: "2026 年 · 考研准备记录",
      summary: cardSummary(cardItems, cardSkipped),
      items: cardItems as object,
      shareSlug: "demo2026card",
    },
  });

  return {
    student: student.id,
    tasks: tasks.length,
    planItems: created.length,
    cardSlug: card.shareSlug,
    cardItems: cardItems.length,
  };
}

async function main() {
  console.log("清理旧数据…");
  await prisma.quizAttempt.deleteMany();
  await prisma.evidence.deleteMany();
  await prisma.deliverable.deleteMany();
  await prisma.taskLog.deleteMany();
  await prisma.experienceCard.deleteMany();
  await prisma.task.deleteMany();
  await prisma.planItem.deleteMany();
  await prisma.agentMessage.deleteMany();
  await prisma.agentSession.deleteMany();
  await prisma.goal.deleteMany();
  await prisma.semesterGpa.deleteMany();
  await prisma.student.deleteMany();
  await prisma.benchmark.deleteMany();
  await prisma.resource.deleteMany();
  await prisma.quizItem.deleteMany();
  await prisma.kbChunk.deleteMany();
  await prisma.kbDoc.deleteMany();

  const benchmarks = await seedBenchmarks();
  const resources = await seedResources();
  const kb = await seedKb();
  const quiz = await seedQuiz();
  const demo = await seedDemoStudent();

  console.log(`基准库 ${benchmarks} 条 / 信息广场 ${resources} 条 / 资料 ${kb.docs} 篇 ${kb.chunks} 片 / 题库 ${quiz} 道`);
  console.log(`演示账号 token=${DEMO_TOKEN}，任务 ${demo.tasks} 条，梯度 ${demo.planItems} 条`);
  console.log(`经历卡 /card/${demo.cardSlug}（${demo.cardItems} 条可公开记录）`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
