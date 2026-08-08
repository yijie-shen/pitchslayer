import { isChineseLocale, type AppLocale } from "@/lib/locale";
import { EVIDENCE_KIND_LEVEL, normalizeBrief } from "@/lib/rubric";
import type {
  BriefSnapshot,
  EvidenceDirection,
  FounderEvidenceKind,
  NextExperiment,
  Provenance,
  QA,
  VentureStage,
  Verdict,
  VerdictResult,
} from "@/lib/types";

export interface PdfReportData {
  score: number;
  label: string;
  history: QA[];
  weakest: QA[];
  provenance: Provenance;
  entryScore: number;
  scorePath: number[];
  brief: BriefSnapshot;
  verdict: VerdictResult;
  locale: AppLocale;
  runId?: string;
}

export interface PdfEvidenceAuditRecord {
  schemaVersion: 3;
  submittedEvidence: {
    referenceId: "F1";
    selfReported: true;
    frozenForVerdict: true;
    stage: VentureStage;
    evidenceKind: FounderEvidenceKind;
    evidenceLevel: number;
    evidenceCount: number;
    evidenceDirection: EvidenceDirection;
    evidenceSummary: string;
    currentAlternative: string;
  };
  rubricVersion: string;
  verdict: Verdict;
  nextExperiment: NextExperiment | null;
}

export function pdfEvidenceAuditRecord(
  data: Pick<PdfReportData, "brief" | "verdict">,
): PdfEvidenceAuditRecord {
  const brief = normalizeBrief(data.brief);
  return {
    schemaVersion: 3,
    submittedEvidence: {
      referenceId: "F1",
      selfReported: true,
      frozenForVerdict: true,
      stage: brief.ventureStage,
      evidenceKind: brief.evidenceKind,
      evidenceLevel:
        data.verdict.assessment?.founderEvidenceLevel ?? EVIDENCE_KIND_LEVEL[brief.evidenceKind],
      evidenceCount: brief.evidenceCount,
      evidenceDirection: brief.evidenceDirection,
      evidenceSummary: brief.evidenceSummary,
      currentAlternative: brief.currentAlternative,
    },
    rubricVersion: data.verdict.assessment?.rubricVersion ?? "legacy-weighted-v2",
    verdict: data.verdict.verdict,
    nextExperiment: data.verdict.nextExperiment ?? null,
  };
}

const PAGE_W = 1240;
const PAGE_H = 1754;
const PDF_W = 595.28;
const PDF_H = 841.89;
const NO_LINE_START = /^[，。！？：；、）》】”’％,.!?;:)]/;
const NO_LINE_END = /[（《【“‘(]$/;

const COLORS = {
  shell: "#11100e",
  shellLine: "#38332e",
  paper: "#f4efe4",
  paperRaised: "#ebe3d5",
  ink: "#171512",
  muted: "#6f685f",
  line: "#b9b0a3",
  red: "#bd3328",
  white: "#ffffff",
};

interface Fonts {
  body: string;
  sans: string;
  mono: string;
}

function cssFont(variable: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return value ? `${value}, ${fallback}` : fallback;
}

function reportFonts(locale: AppLocale): Fonts {
  const sans = cssFont("--font-instrument-sans", '"Helvetica Neue", Arial, sans-serif');
  const cjk = cssFont(
    "--font-noto-sans-sc",
    '"PingFang SC", "Microsoft YaHei", sans-serif',
  );
  return {
    body: isChineseLocale(locale) ? cjk : sans,
    sans,
    mono: cssFont("--font-ibm-plex-mono", '"SF Mono", Menlo, monospace'),
  };
}

function textTokens(text: string, locale: AppLocale): string[] {
  if (isChineseLocale(locale)) {
    const Segmenter = Intl.Segmenter;
    if (Segmenter) {
      return Array.from(
        new Segmenter("zh-CN", { granularity: "grapheme" }).segment(text),
        (item) => item.segment,
      );
    }
    return Array.from(text);
  }
  return text.split(/(\s+)/).filter(Boolean);
}

export function wrapPdfText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  locale: AppLocale,
): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  const lines: string[] = [];
  let current = "";
  const pending = textTokens(normalized, locale);
  let truncated = false;

  while (pending.length > 0) {
    const token = pending.shift()!;
    const candidate = `${current}${token}`;
    if (context.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (NO_LINE_START.test(token) && current && context.measureText(candidate).width <= maxWidth + 18) {
      current = candidate;
      continue;
    }

    if (!current) {
      const graphemes = Array.from(token);
      let fitting = "";
      while (
        graphemes.length > 0 &&
        context.measureText(`${fitting}${graphemes[0]}`).width <= maxWidth
      ) {
        fitting += graphemes.shift();
      }
      if (!fitting) fitting = graphemes.shift() ?? "";
      lines.push(fitting);
      const remainder = graphemes.join("");
      if (remainder) pending.unshift(remainder);
      if (lines.length >= maxLines) {
        truncated = pending.length > 0;
        break;
      }
      continue;
    }

    if (NO_LINE_END.test(current)) {
      const opener = current.slice(-1);
      current = current.slice(0, -1);
      if (current) lines.push(current.trimEnd());
      current = opener;
      pending.unshift(token);
    } else {
      lines.push(current.trimEnd());
      current = "";
      const trimmedToken = token.trimStart();
      if (trimmedToken) pending.unshift(trimmedToken);
    }

    if (lines.length >= maxLines) {
      truncated = true;
      break;
    }
  }

  if (current && lines.length < maxLines) lines.push(current.trim());
  if ((truncated || pending.length > 0) && lines.length > 0) {
    let last = lines[lines.length - 1].replace(/[，。！？：；、,.!?;:\s]+$/, "");
    while (last && context.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

function createPage(): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not supported in this browser.");
  return { canvas, context };
}

function drawLines(
  context: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
): void {
  lines.forEach((line, index) => context.fillText(line, x, y + index * lineHeight));
}

function drawWrapped(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  maxLines: number,
  lineHeight: number,
  locale: AppLocale,
): string[] {
  const lines = wrapPdfText(context, text, maxWidth, maxLines, locale);
  drawLines(context, lines, x, y, lineHeight);
  return lines;
}

function drawFrame(context: CanvasRenderingContext2D, fonts: Fonts, pageNumber: number): void {
  context.textBaseline = "top";
  context.textAlign = "left";
  context.fillStyle = COLORS.shell;
  context.fillRect(0, 0, PAGE_W, PAGE_H);
  context.strokeStyle = COLORS.shellLine;
  context.lineWidth = 2;
  context.strokeRect(18, 18, PAGE_W - 36, PAGE_H - 36);
  context.fillStyle = COLORS.paper;
  context.fillRect(40, 40, PAGE_W - 80, PAGE_H - 80);
  context.strokeStyle = COLORS.line;
  context.lineWidth = 1;
  context.strokeRect(56, 56, PAGE_W - 112, PAGE_H - 112);
  context.fillStyle = COLORS.red;
  context.fillRect(56, 56, 8, PAGE_H - 112);

  context.fillStyle = COLORS.ink;
  context.font = `700 40px ${fonts.sans}`;
  context.fillText("PITCH", 92, 84);
  const pitchWidth = context.measureText("PITCH").width;
  context.fillStyle = COLORS.red;
  context.fillText("SLAYER", 92 + pitchWidth, 84);

  context.fillStyle = COLORS.muted;
  context.font = `500 17px ${fonts.mono}`;
  context.textAlign = "right";
  context.fillText(`${String(pageNumber).padStart(2, "0")} / 02`, 1144, 1666);
  context.textAlign = "left";
  context.fillText("PITCHSLAYER.VERCEL.APP", 92, 1666);
}

function drawRule(context: CanvasRenderingContext2D, y: number): void {
  context.strokeStyle = COLORS.line;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(92, y);
  context.lineTo(1144, y);
  context.stroke();
}

function formatDate(locale: AppLocale, date = new Date()): string {
  return new Intl.DateTimeFormat(isChineseLocale(locale) ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date);
}

export function pdfReportModeCopy(provenance: Provenance, locale: AppLocale): string {
  const zh = isChineseLocale(locale);
  if (provenance.degraded) return zh ? "确定性备用评审" : "Deterministic fallback panel";
  if (provenance.generationMode === "mock") return zh ? "确定性演示评审" : "Deterministic demo panel";
  const provider = provenance.provider === "deepseek"
    ? "DeepSeek"
    : provenance.provider === "anthropic"
      ? "Anthropic"
      : zh ? "实时 AI" : "Live AI";
  return zh ? `实时 AI 评审 · ${provider}` : `Live AI panel · ${provider}`;
}

function evidenceModeCopy(provenance: Provenance, locale: AppLocale): string {
  if (isChineseLocale(locale)) {
    return provenance.evidenceMode === "live-search" ? "实时网络证据" : "缓存演示证据";
  }
  return provenance.evidenceMode === "live-search" ? "Live web evidence" : "Cached demo evidence";
}

function scorecardRows(data: PdfReportData): Array<{ label: string; value: number; max: number }> {
  const zh = isChineseLocale(data.locale);
  if (data.verdict.assessment) {
    const profile = data.verdict.assessment.profile;
    return [
      { label: zh ? "客户问题" : "Customer problem", value: profile.customerProblem, max: 4 },
      { label: zh ? "价值与行为" : "Value & behavior", value: profile.valueBehavior, max: 4 },
      { label: zh ? "可行性" : "Feasibility", value: profile.feasibility, max: 4 },
      { label: zh ? "商业可持续性" : "Business viability", value: profile.viability, max: 4 },
      { label: zh ? "竞争优势" : "Competitive advantage", value: profile.advantage, max: 4 },
    ];
  }
  return [
    { label: zh ? "痛点强度" : "Pain intensity", value: data.verdict.scorecard.pain, max: 10 },
    { label: zh ? "差异化" : "Differentiation", value: data.verdict.scorecard.differentiation, max: 10 },
    { label: zh ? "可行性" : "Feasibility", value: data.verdict.scorecard.feasibility, max: 10 },
    {
      label: zh ? "抗替代性" : "Substitution resistance",
      value: data.verdict.scorecard.substitutionResistance,
      max: 10,
    },
    { label: zh ? "演示潜力" : "Demo potential", value: data.verdict.scorecard.demoPotential, max: 10 },
  ];
}

function verdictCopy(verdict: VerdictResult["verdict"], locale: AppLocale): string {
  if (!isChineseLocale(locale)) return verdict;
  if (verdict === "BUILD") return "构建";
  if (verdict === "TEST") return "测试";
  if (verdict === "PIVOT") return "转向";
  return "终止";
}

function drawPageOne(data: PdfReportData, fonts: Fonts): HTMLCanvasElement {
  const { canvas, context } = createPage();
  const zh = isChineseLocale(data.locale);
  const path = data.scorePath.length > 0 ? data.scorePath : [data.entryScore, data.score];
  drawFrame(context, fonts, 1);

  context.fillStyle = COLORS.muted;
  context.font = `500 20px ${fonts.mono}`;
  context.textAlign = "right";
  context.fillText(zh ? "创意答辩报告 · 终局" : "IDEA DEFENSE REPORT · FINAL", 1144, 91);
  context.fillText(formatDate(data.locale).toUpperCase(), 1144, 123);
  context.textAlign = "left";
  drawRule(context, 164);

  context.fillStyle = COLORS.muted;
  context.font = `600 18px ${fonts.mono}`;
  context.fillText(zh ? "创意 / IDEA" : "IDEA", 92, 198);
  context.fillStyle = COLORS.ink;
  context.font = `700 ${zh ? 43 : 47}px ${fonts.body}`;
  drawWrapped(
    context,
    data.brief.idea || (zh ? "未命名提案" : "Untitled pitch"),
    92,
    234,
    1052,
    3,
    56,
    data.locale,
  );

  context.fillStyle = COLORS.muted;
  context.font = `600 17px ${fonts.mono}`;
  context.fillText(zh ? "目标用户" : "TARGET USER", 92, 402);
  context.fillStyle = COLORS.ink;
  context.font = `500 28px ${fonts.body}`;
  drawWrapped(context, data.brief.targetUser, 260, 394, 884, 2, 36, data.locale);

  context.fillStyle = COLORS.paperRaised;
  context.fillRect(92, 482, 1052, 190);
  context.fillStyle = COLORS.red;
  context.fillRect(92, 482, 7, 190);
  context.fillStyle = COLORS.muted;
  context.font = `600 17px ${fonts.mono}`;
  context.fillText(zh ? "答辩起点" : "DEFENSE START", 126, 516);
  context.fillText(zh ? "答辩终局" : "DEFENSE FINAL", 360, 516);
  context.fillStyle = COLORS.ink;
  context.font = `700 78px ${fonts.sans}`;
  context.fillText(String(data.entryScore), 124, 545);
  context.fillStyle = COLORS.red;
  context.font = `500 42px ${fonts.sans}`;
  context.fillText("→", 275, 566);
  context.fillStyle = COLORS.ink;
  context.font = `700 78px ${fonts.sans}`;
  context.fillText(String(data.score), 356, 545);
  context.fillStyle = COLORS.muted;
  context.font = `500 21px ${fonts.mono}`;
  context.fillText("/100", 470, 592);

  context.save();
  context.translate(924, 578);
  context.rotate(-0.045);
  context.strokeStyle = COLORS.red;
  context.lineWidth = 5;
  context.strokeRect(-154, -51, 308, 102);
  context.strokeRect(-144, -41, 288, 82);
  context.fillStyle = COLORS.red;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `800 ${zh ? 32 : 37}px ${fonts.body}`;
  context.fillText(data.label.toUpperCase(), 0, 2);
  context.restore();
  context.textBaseline = "top";
  context.textAlign = "left";

  context.fillStyle = COLORS.muted;
  context.font = `600 17px ${fonts.mono}`;
  context.fillText(zh ? "残酷真相" : "BRUTAL TRUTH", 92, 716);
  context.fillText(zh ? "下一项实验" : "NEXT EXPERIMENT", 640, 716);
  context.fillStyle = COLORS.ink;
  context.font = `500 ${zh ? 27 : 29}px ${fonts.body}`;
  drawWrapped(context, data.verdict.brutalTruth, 92, 752, 492, 5, 38, data.locale);
  drawWrapped(context, data.verdict.recommendedPivot, 640, 752, 504, 5, 38, data.locale);
  context.strokeStyle = COLORS.line;
  context.beginPath();
  context.moveTo(612, 716);
  context.lineTo(612, 970);
  context.stroke();

  drawRule(context, 1006);
  context.fillStyle = COLORS.muted;
  context.font = `600 18px ${fonts.mono}`;
  context.fillText(
    data.verdict.assessment
      ? zh ? "五域证据等级" : "FIVE-DOMAIN EVIDENCE PROFILE"
      : zh ? "旧版五维评分" : "LEGACY FIVE-DIMENSION SCORECARD",
    92,
    1038,
  );
  context.textAlign = "right";
  context.fillStyle = COLORS.red;
  context.fillText(verdictCopy(data.verdict.verdict, data.locale), 1144, 1038);
  context.textAlign = "left";

  scorecardRows(data).forEach((item, index) => {
    const y = 1092 + index * 57;
    const clamped = Math.max(0, Math.min(item.max, item.value));
    context.fillStyle = COLORS.ink;
    context.font = `600 22px ${fonts.body}`;
    context.fillText(item.label, 92, y);
    context.fillStyle = "#d8cfc1";
    context.fillRect(440, y + 5, 580, 14);
    context.fillStyle = COLORS.red;
    context.fillRect(440, y + 5, 580 * (clamped / item.max), 14);
    context.fillStyle = COLORS.ink;
    context.font = `700 22px ${fonts.mono}`;
    context.textAlign = "right";
    context.fillText(
      data.verdict.assessment ? `E${clamped}` : `${clamped}/${item.max}`,
      1144,
      y - 2,
    );
    context.textAlign = "left";
  });

  drawRule(context, 1394);
  context.fillStyle = COLORS.muted;
  context.font = `600 18px ${fonts.mono}`;
  context.fillText(zh ? "答辩轨迹" : "DEFENSE TRAJECTORY", 92, 1426);
  context.textAlign = "right";
  context.fillText(
    `${data.history.length} ${zh ? "轮" : data.history.length === 1 ? "ROUND" : "ROUNDS"}`,
    1144,
    1426,
  );
  context.textAlign = "left";
  const startX = 116;
  const endX = 1120;
  const trackY = 1516;
  context.strokeStyle = "#9e9588";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(startX, trackY);
  context.lineTo(endX, trackY);
  context.stroke();
  path.forEach((value, index) => {
    const x = path.length === 1 ? startX : startX + (index / (path.length - 1)) * (endX - startX);
    context.beginPath();
    context.arc(x, trackY, index === path.length - 1 ? 10 : 7, 0, Math.PI * 2);
    context.fillStyle = index === path.length - 1 ? COLORS.red : COLORS.ink;
    context.fill();
    context.fillStyle = COLORS.muted;
    context.font = `600 17px ${fonts.mono}`;
    context.textAlign = "center";
    context.fillText(String(value), x, trackY + 24);
  });
  context.textAlign = "left";

  context.fillStyle = COLORS.muted;
  context.font = `500 16px ${fonts.mono}`;
  drawWrapped(
    context,
    `${pdfReportModeCopy(data.provenance, data.locale)} · ${evidenceModeCopy(data.provenance, data.locale)}` +
      (data.verdict.assessment
        ? ` · ${data.verdict.assessment.rubricVersion} · ${data.verdict.assessment.passedGates}/${data.verdict.assessment.totalGates} gates`
        : " · legacy weighted rubric"),
    92,
    1602,
    760,
    1,
    20,
    data.locale,
  );
  context.textAlign = "right";
  context.fillText(
    data.runId ? `${zh ? "记录" : "RUN"} ${data.runId.slice(0, 14)}` : zh ? "匿名排练" : "ANONYMOUS REHEARSAL",
    1144,
    1602,
  );
  context.textAlign = "left";
  return canvas;
}

function sourceTypeCopy(sourceType: VerdictResult["evidence"][number]["sourceType"], locale: AppLocale): string {
  if (!isChineseLocale(locale)) return sourceType.toUpperCase();
  const labels = {
    competitor: "竞品",
    forum: "论坛",
    substitute: "替代方案",
    pricing: "定价",
  } as const;
  return labels[sourceType];
}

function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.slice(0, 42);
  }
}

function evidenceKindCopy(kind: FounderEvidenceKind, level: number, locale: AppLocale): string {
  const labels: Record<FounderEvidenceKind, { en: string; zh: string }> = {
    claim: { en: "Claim only", zh: "只有主张" },
    secondary: { en: "Secondary research", zh: "二手资料" },
    interview: { en: "First-hand interview", zh: "一手访谈" },
    behavior: { en: "Observed behavior", zh: "观察行为" },
    commitment: { en: "Economic commitment", zh: "经济承诺" },
  };
  const label = labels[kind];
  return `${isChineseLocale(locale) ? label.zh : label.en} · E${level}`;
}

function evidenceDirectionCopy(direction: EvidenceDirection, locale: AppLocale): string {
  const labels: Record<EvidenceDirection, { en: string; zh: string }> = {
    untested: { en: "Untested", zh: "尚未测试" },
    supports: { en: "Supports hypothesis", zh: "支持当前假设" },
    mixed: { en: "Mixed / uncertain", zh: "混合 / 不确定" },
    contradicts: { en: "Contradicts hypothesis", zh: "反驳当前假设" },
  };
  const label = labels[direction];
  return isChineseLocale(locale) ? label.zh : label.en;
}

function auditValue(
  value: string,
  locale: AppLocale,
  emptyEnglish: string,
  emptyChinese: string,
): string {
  return value || (isChineseLocale(locale) ? emptyChinese : emptyEnglish);
}

function drawPageTwo(data: PdfReportData, fonts: Fonts): HTMLCanvasElement {
  const { canvas, context } = createPage();
  const zh = isChineseLocale(data.locale);
  const audit = pdfEvidenceAuditRecord(data);
  const submitted = audit.submittedEvidence;
  drawFrame(context, fonts, 2);

  context.fillStyle = COLORS.muted;
  context.font = `500 20px ${fonts.mono}`;
  context.textAlign = "right";
  context.fillText(zh ? "F1 提交记录 · 判决 · 实验" : "F1 SUBMISSION · VERDICT · EXPERIMENT", 1144, 91);
  context.textAlign = "left";
  drawRule(context, 164);

  context.fillStyle = COLORS.ink;
  context.font = `700 ${zh ? 40 : 44}px ${fonts.body}`;
  context.fillText(zh ? "提交证据快照" : "Submitted evidence snapshot", 92, 194);
  context.fillStyle = COLORS.muted;
  context.font = `600 17px ${fonts.mono}`;
  context.fillText(
    zh
      ? "F1 · 创始人自述 · 已冻结用于本次判决 · 未经独立核验"
      : "F1 · SELF-REPORTED · FROZEN FOR THIS VERDICT · NOT INDEPENDENTLY VERIFIED",
    92,
    252,
  );

  context.fillStyle = COLORS.paperRaised;
  context.fillRect(92, 300, 1052, 404);
  context.fillStyle = COLORS.red;
  context.fillRect(92, 300, 7, 404);

  const snapshotMeta = [
    {
      label: zh ? "判决" : "VERDICT",
      value: verdictCopy(audit.verdict, data.locale),
      x: 122,
      width: 145,
    },
    {
      label: zh ? "阶段" : "STAGE",
      value: submitted.stage.toUpperCase(),
      x: 292,
      width: 135,
    },
    {
      label: zh ? "证据类型" : "EVIDENCE TYPE",
      value: evidenceKindCopy(submitted.evidenceKind, submitted.evidenceLevel, data.locale),
      x: 452,
      width: 250,
    },
    {
      label: zh ? "数据点" : "COUNT",
      value: String(submitted.evidenceCount),
      x: 732,
      width: 90,
    },
    {
      label: zh ? "结果方向" : "DIRECTION",
      value: evidenceDirectionCopy(submitted.evidenceDirection, data.locale),
      x: 852,
      width: 260,
    },
  ];
  snapshotMeta.forEach((item) => {
    context.fillStyle = COLORS.muted;
    context.font = `600 14px ${fonts.mono}`;
    context.fillText(item.label, item.x, 328);
    context.fillStyle = item.label === (zh ? "判决" : "VERDICT") ? COLORS.red : COLORS.ink;
    context.font = `700 ${zh ? 21 : 22}px ${fonts.body}`;
    drawWrapped(context, item.value, item.x, 354, item.width, 2, 27, data.locale);
  });

  context.fillStyle = COLORS.muted;
  context.font = `600 14px ${fonts.mono}`;
  context.fillText(zh ? "规则版本" : "RUBRIC VERSION", 122, 420);
  context.fillStyle = COLORS.ink;
  context.font = `600 18px ${fonts.mono}`;
  context.fillText(audit.rubricVersion, 122, 446);

  context.fillStyle = COLORS.muted;
  context.font = `600 14px ${fonts.mono}`;
  context.fillText(zh ? "当前替代方案" : "CURRENT ALTERNATIVE", 122, 494);
  context.fillStyle = COLORS.ink;
  context.font = `500 ${zh ? 21 : 22}px ${fonts.body}`;
  drawWrapped(
    context,
    auditValue(submitted.currentAlternative, data.locale, "Not submitted", "未提交"),
    122,
    520,
    964,
    2,
    29,
    data.locale,
  );

  context.fillStyle = COLORS.muted;
  context.font = `600 14px ${fonts.mono}`;
  context.fillText(zh ? "观察摘要" : "EVIDENCE SUMMARY", 122, 586);
  context.fillStyle = COLORS.ink;
  context.font = `500 ${zh ? 21 : 22}px ${fonts.body}`;
  drawWrapped(
    context,
    auditValue(
      submitted.evidenceSummary,
      data.locale,
      "No observation submitted",
      "未提交观察结果",
    ),
    122,
    612,
    964,
    3,
    27,
    data.locale,
  );

  const experimentTop = 748;
  drawRule(context, experimentTop);
  context.fillStyle = COLORS.ink;
  context.font = `700 ${zh ? 34 : 37}px ${fonts.body}`;
  context.fillText(zh ? "下一项预注册实验" : "Next precommitted experiment", 92, experimentTop + 28);

  if (audit.nextExperiment) {
    const experiment = audit.nextExperiment;
    context.fillStyle = COLORS.muted;
    context.font = `600 14px ${fonts.mono}`;
    context.fillText(zh ? "假设" : "HYPOTHESIS", 92, 830);
    context.fillStyle = COLORS.ink;
    context.font = `600 ${zh ? 22 : 23}px ${fonts.body}`;
    drawWrapped(context, experiment.hypothesis, 92, 858, 1052, 3, 30, data.locale);

    context.fillStyle = COLORS.muted;
    context.font = `600 14px ${fonts.mono}`;
    context.fillText(zh ? "方法" : "METHOD", 92, 950);
    context.fillStyle = COLORS.ink;
    context.font = `500 ${zh ? 20 : 21}px ${fonts.body}`;
    drawWrapped(context, experiment.method, 92, 978, 1052, 2, 28, data.locale);

    context.fillStyle = COLORS.muted;
    context.font = `600 14px ${fonts.mono}`;
    context.fillText(zh ? "指标" : "METRIC", 92, 1048);
    context.fillStyle = COLORS.ink;
    context.font = `500 ${zh ? 20 : 21}px ${fonts.body}`;
    drawWrapped(context, experiment.metric, 92, 1076, 1052, 2, 28, data.locale);

    context.fillStyle = "#eee6d9";
    context.fillRect(92, 1150, 510, 154);
    context.fillRect(634, 1150, 510, 154);
    context.fillStyle = COLORS.muted;
    context.font = `600 14px ${fonts.mono}`;
    context.fillText(zh ? "通过阈值" : "PASS THRESHOLD", 118, 1174);
    context.fillText(zh ? "失败阈值" : "FAIL THRESHOLD", 660, 1174);
    context.fillStyle = COLORS.ink;
    context.font = `500 ${zh ? 19 : 20}px ${fonts.body}`;
    drawWrapped(context, experiment.passThreshold, 118, 1202, 458, 3, 26, data.locale);
    drawWrapped(context, experiment.failThreshold, 660, 1202, 458, 3, 26, data.locale);

    context.fillStyle = COLORS.muted;
    context.font = `600 14px ${fonts.mono}`;
    context.fillText(zh ? "时限" : "TIMEBOX", 92, 1332);
    context.fillStyle = COLORS.red;
    context.font = `700 23px ${fonts.body}`;
    context.fillText(experiment.timebox, 212, 1326);
  } else {
    context.fillStyle = COLORS.muted;
    context.font = `500 22px ${fonts.body}`;
    context.fillText(
      zh ? "本轮没有结构化的下一项实验。" : "No structured next experiment was attached to this run.",
      92,
      848,
    );
  }

  const sourcesTop = 1400;
  drawRule(context, sourcesTop);
  context.fillStyle = COLORS.muted;
  context.font = `600 16px ${fonts.mono}`;
  context.fillText(zh ? "网页摘要索引" : "WEB-SUMMARY SOURCE INDEX", 92, sourcesTop + 26);
  context.textAlign = "right";
  context.fillText(evidenceModeCopy(data.provenance, data.locale).toUpperCase(), 1144, sourcesTop + 26);
  context.textAlign = "left";

  if (data.verdict.evidence.length === 0) {
    context.fillStyle = COLORS.muted;
    context.font = `500 19px ${fonts.body}`;
    context.fillText(zh ? "本轮没有网页摘要来源。" : "No web-summary sources were attached.", 92, 1470);
  } else {
    data.verdict.evidence.slice(0, 3).forEach((item, index) => {
      const y = 1468 + index * 43;
      context.fillStyle = COLORS.red;
      context.font = `700 14px ${fonts.mono}`;
      context.fillText(`W${index + 1} · ${sourceTypeCopy(item.sourceType, data.locale)}`, 92, y);
      context.fillStyle = COLORS.ink;
      context.font = `500 18px ${fonts.body}`;
      drawWrapped(context, item.title, 280, y - 2, 600, 1, 24, data.locale);
      context.fillStyle = COLORS.muted;
      context.font = `500 14px ${fonts.mono}`;
      context.textAlign = "right";
      context.fillText(sourceHost(item.url), 1144, y + 1);
      context.textAlign = "left";
    });
  }

  context.fillStyle = COLORS.muted;
  context.font = `500 15px ${fonts.mono}`;
  context.fillText(
    zh
      ? "F1 为创始人自述 · 分享前检查机密或可识别信息 · 不构成投资建议"
      : "F1 IS SELF-REPORTED · REVIEW CONFIDENTIAL OR IDENTIFYING DETAILS BEFORE SHARING · NOT INVESTMENT ADVICE",
    92,
    1625,
  );
  return canvas;
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The PDF page could not be encoded."));
    }, "image/png");
  });
}

export async function buildPdfReport(data: PdfReportData): Promise<Blob> {
  try {
    await document.fonts.ready;
  } catch {
    // The canvas renderer will use system fallbacks if web fonts are unavailable.
  }

  const fonts = reportFonts(data.locale);
  const canvases = [drawPageOne(data, fonts), drawPageTwo(data, fonts)];
  const audit = pdfEvidenceAuditRecord(data);
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(`PitchSlayer - ${data.brief.idea || "Idea defense report"}`);
  pdf.setAuthor("PitchSlayer");
  pdf.setSubject(
    `PitchSlayer evidence export v3 · ${audit.rubricVersion} · verdict ${audit.verdict}`,
  );
  pdf.setKeywords([
    "PitchSlayer",
    "evidence export v3",
    audit.rubricVersion,
    `verdict:${audit.verdict}`,
    "F1:self-reported",
    `stage:${audit.submittedEvidence.stage}`,
    `evidence-kind:${audit.submittedEvidence.evidenceKind}`,
    `evidence-count:${audit.submittedEvidence.evidenceCount}`,
    `evidence-direction:${audit.submittedEvidence.evidenceDirection}`,
  ]);
  pdf.setCreator("PitchSlayer");
  pdf.setProducer("PitchSlayer");
  pdf.setCreationDate(new Date());

  for (const canvas of canvases) {
    const pngBlob = await canvasBlob(canvas);
    const image = await pdf.embedPng(await pngBlob.arrayBuffer());
    const page = pdf.addPage([PDF_W, PDF_H]);
    page.drawImage(image, { x: 0, y: 0, width: PDF_W, height: PDF_H });
  }

  const bytes = await pdf.save({ useObjectStreams: true });
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}

export function pdfReportFilename(idea: string, date = new Date()): string {
  const datePart = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
  const slug = idea
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36)
    .replace(/-$/g, "")
    .toLowerCase();
  return `pitchslayer-${slug || "rehearsal"}-${datePart}.pdf`;
}
