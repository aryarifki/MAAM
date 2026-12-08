import type { AccountKey, GroupMemberRole, GroupSharedSkill } from "./types";

export const MAX_IMPORT_FILE_BYTES = 1024 * 1024;
export const ALLOWED_IMPORT_EXTENSIONS = [".md", ".markdown", ".txt"] as const;

export const MAX_SHARED_CONTEXT_CHARS = 8000;
export const MAX_SHARED_SKILLS_COUNT = 30;
export const MAX_SKILL_NAME_CHARS = 40;
export const MAX_SKILL_DESC_CHARS = 120;
export const MAX_SKILL_CONTENT_CHARS = 2000;
export const MAX_MEMBER_ROLE_CHARS = 500;
export const SITE_RULES_SKILL_NAME = "Aturan Situs";

export type KnowledgeSectionKey = "context" | "skills" | "roles" | "siteRules";

export interface GroupMemberInfo {
  member: AccountKey;
  alias: string;
}

export interface ParsedSkillDraft {
  name: string;
  description: string;
  content: string;
}

export interface ParsedRoleMatch {
  member: AccountKey;
  heading: string;
  role: string;
}

export type ParserWarning =
  | { code: "preamble_text" }
  | { code: "unknown_heading"; heading: string }
  | { code: "duplicate_heading"; heading: string; section: KnowledgeSectionKey }
  | { code: "unmatched_role_heading"; heading: string }
  | { code: "site_rules_non_json_array" };

export type ValidationErrorItem =
  | { section: "context"; code: "context_too_long"; count: number; limit: number }
  | { section: "skills"; code: "too_many_skills"; count: number; limit: number }
  | { section: "skills"; code: "skill_name_too_long"; name: string; count: number; limit: number }
  | { section: "skills"; code: "skill_content_too_long"; name: string; count: number; limit: number }
  | { section: "skills"; code: "skill_content_empty"; name: string }
  | { section: "roles"; code: "role_too_long"; heading: string; count: number; limit: number }
  | { section: "siteRules"; code: "site_rules_skill_too_long"; count: number; limit: number };

export type ImportFileMetaResult =
  | { ok: true }
  | {
      ok: false;
      errorCode: "invalid_extension" | "file_too_large";
      filename: string;
      sizeBytes: number;
    };

export interface KnowledgeImportPreviewState {
  filename: string;
  presentSections: Record<KnowledgeSectionKey, boolean>;
  duplicateSections: Record<KnowledgeSectionKey, boolean>;
  rawSections: Record<KnowledgeSectionKey, string>;
  parserWarnings: ParserWarning[];
  unmatchedRoleHeadings: string[];
  siteRulesNonJsonWarning: boolean;
  validationErrors: ValidationErrorItem[];
}

export type ParseKnowledgeMarkdownResult =
  | {
      ok: true;
      preview: KnowledgeImportPreviewState;
    }
  | {
      ok: false;
      fatalError: { code: "empty_file" | "no_recognized_sections" };
      warnings: ParserWarning[];
    };

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

export function validateImportFileMeta(filename: string, sizeBytes: number): ImportFileMetaResult {
  const lower = filename.trim().toLowerCase();
  const hasAllowedExt = ALLOWED_IMPORT_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt) {
    return { ok: false, errorCode: "invalid_extension", filename, sizeBytes };
  }
  if (sizeBytes > MAX_IMPORT_FILE_BYTES) {
    return { ok: false, errorCode: "file_too_large", filename, sizeBytes };
  }
  return { ok: true };
}

export function normalizeMarkdownText(raw: string): string {
  const withoutBom = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  return withoutBom.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function classifySectionHeading(heading: string): KnowledgeSectionKey | null {
  const normalized = heading.trim().replace(/\s+/g, " ").toLowerCase();
  if (!normalized) return null;

  if (
    normalized === "konteks bersama" ||
    normalized === "shared context" ||
    normalized === "共享上下文" ||
    /^bidang\s+1\b/.test(normalized)
  ) {
    return "context";
  }
  if (
    normalized === "keahlian bersama" ||
    normalized === "shared skills" ||
    normalized === "共享技能" ||
    /^bidang\s+2\b/.test(normalized)
  ) {
    return "skills";
  }
  if (
    normalized === "peran & sesi" ||
    normalized === "peran anggota" ||
    normalized === "member roles" ||
    normalized === "分工 & 会话" ||
    normalized === "分工" ||
    /^bidang\s+3\b/.test(normalized)
  ) {
    return "roles";
  }
  if (
    normalized === "aturan situs" ||
    normalized === "site rules" ||
    normalized === "站点规则" ||
    /^bidang\s+4\b/.test(normalized)
  ) {
    return "siteRules";
  }
  return null;
}

function isFenceLine(trimmedLine: string): string | null {
  const m = trimmedLine.match(/^(`{3,}|~{3,})/);
  return m ? m[1] : null;
}

function splitLevel3Sections(body: string): Array<{ heading: string; body: string }> {
  const lines = body.split("\n");
  const blocks: Array<{ heading: string; bodyLines: string[] }> = [];
  let activeFence: string | null = null;
  let current: { heading: string; bodyLines: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const fence = isFenceLine(trimmed);
    if (fence) {
      if (!activeFence) {
        activeFence = fence[0];
      } else if (trimmed.startsWith(activeFence.repeat(3))) {
        activeFence = null;
      }
    }

    if (!activeFence) {
      const h3 = line.match(/^###\s+(.+?)\s*$/);
      if (h3) {
        current = { heading: h3[1].trim(), bodyLines: [] };
        blocks.push(current);
        continue;
      }
    }

    if (current) {
      current.bodyLines.push(line);
    }
  }

  return blocks.map((b) => ({
    heading: b.heading,
    body: b.bodyLines.join("\n").trim(),
  }));
}

export function parseSkillsSection(body: string): ParsedSkillDraft[] {
  const trimmed = body.trim();
  if (!trimmed) return [];

  const subSections = splitLevel3Sections(trimmed);
  if (subSections.length === 0) {
    return [
      {
        name: "Keahlian bersama",
        description: "",
        content: trimmed,
      },
    ];
  }

  return subSections
    .filter((s) => s.heading.length > 0)
    .map((s) => ({
      name: s.heading,
      description: "",
      content: s.body,
    }));
}

function sameAccountKey(a: AccountKey, b: AccountKey): boolean {
  return a.providerId === b.providerId && a.uuid === b.uuid;
}

function matchMemberByHeading(heading: string, members: GroupMemberInfo[]): GroupMemberInfo | null {
  const cleanHeading = heading.trim();
  if (!cleanHeading) return null;

  const emails = cleanHeading.match(EMAIL_RE) ?? [];
  if (emails.length > 0) {
    for (const email of emails) {
      const lowerEmail = email.toLowerCase();
      const exactEmailMatch = members.find((m) => m.alias.trim().toLowerCase() === lowerEmail);
      if (exactEmailMatch) return exactEmailMatch;
      const containsEmailMatch = members.find((m) => m.alias.toLowerCase().includes(lowerEmail));
      if (containsEmailMatch) return containsEmailMatch;
    }
    return null;
  }

  const lowerHeading = cleanHeading.toLowerCase();
  return members.find((m) => m.alias.trim().toLowerCase() === lowerHeading) ?? null;
}

export function parseRolesSection(
  body: string,
  members: GroupMemberInfo[]
): { matched: ParsedRoleMatch[]; unmatchedHeadings: string[] } {
  const trimmed = body.trim();
  if (!trimmed) return { matched: [], unmatchedHeadings: [] };

  const subSections = splitLevel3Sections(trimmed);
  const matched: ParsedRoleMatch[] = [];
  const unmatchedHeadings: string[] = [];

  for (const sub of subSections) {
    const memberInfo = matchMemberByHeading(sub.heading, members);
    if (!memberInfo) {
      unmatchedHeadings.push(sub.heading);
      continue;
    }
    const existingIdx = matched.findIndex((item) => sameAccountKey(item.member, memberInfo.member));
    if (existingIdx >= 0) {
      matched[existingIdx] = {
        member: memberInfo.member,
        heading: sub.heading,
        role: sub.body,
      };
    } else {
      matched.push({
        member: memberInfo.member,
        heading: sub.heading,
        role: sub.body,
      });
    }
  }

  return { matched, unmatchedHeadings };
}

export function parseSiteRulesSection(body: string): string {
  const trimmed = body.trim();
  if (!trimmed) return "";

  const fenceMatch = trimmed.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

export function isValidSiteAdaptersJson(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return (
      Array.isArray(parsed) &&
      parsed.every((item) => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    );
  } catch {
    return false;
  }
}

export function isSiteRulesProse(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && !isValidSiteAdaptersJson(trimmed);
}

export function validatePreviewSections(
  preview: KnowledgeImportPreviewState,
  members: GroupMemberInfo[]
): KnowledgeImportPreviewState {
  const validationErrors: ValidationErrorItem[] = [];
  let unmatchedRoleHeadings: string[] = [];
  let siteRulesNonJsonWarning = false;

  if (preview.presentSections.context) {
    const ctxLen = preview.rawSections.context.trim().length;
    if (ctxLen > MAX_SHARED_CONTEXT_CHARS) {
      validationErrors.push({
        section: "context",
        code: "context_too_long",
        count: ctxLen,
        limit: MAX_SHARED_CONTEXT_CHARS,
      });
    }
  }

  let totalSkillsCount = 0;
  if (preview.presentSections.skills) {
    const skills = parseSkillsSection(preview.rawSections.skills);
    totalSkillsCount = skills.length;
    if (skills.length > MAX_SHARED_SKILLS_COUNT) {
      validationErrors.push({
        section: "skills",
        code: "too_many_skills",
        count: skills.length,
        limit: MAX_SHARED_SKILLS_COUNT,
      });
    }
    for (const sk of skills) {
      if (sk.name.length > MAX_SKILL_NAME_CHARS) {
        validationErrors.push({
          section: "skills",
          code: "skill_name_too_long",
          name: sk.name,
          count: sk.name.length,
          limit: MAX_SKILL_NAME_CHARS,
        });
      }
      if (sk.content.length > MAX_SKILL_CONTENT_CHARS) {
        validationErrors.push({
          section: "skills",
          code: "skill_content_too_long",
          name: sk.name,
          count: sk.content.length,
          limit: MAX_SKILL_CONTENT_CHARS,
        });
      } else if (sk.content.length === 0) {
        validationErrors.push({
          section: "skills",
          code: "skill_content_empty",
          name: sk.name,
        });
      }
    }
  }

  if (preview.presentSections.roles) {
    const rolesRes = parseRolesSection(preview.rawSections.roles, members);
    unmatchedRoleHeadings = rolesRes.unmatchedHeadings;
    for (const r of rolesRes.matched) {
      if (r.role.length > MAX_MEMBER_ROLE_CHARS) {
        validationErrors.push({
          section: "roles",
          code: "role_too_long",
          heading: r.heading,
          count: r.role.length,
          limit: MAX_MEMBER_ROLE_CHARS,
        });
      }
    }
  }

  if (preview.presentSections.siteRules) {
    const siteText = preview.rawSections.siteRules.trim();
    if (isSiteRulesProse(siteText)) {
      siteRulesNonJsonWarning = true;
      if (siteText.length > MAX_SKILL_CONTENT_CHARS) {
        validationErrors.push({
          section: "siteRules",
          code: "site_rules_skill_too_long",
          count: siteText.length,
          limit: MAX_SKILL_CONTENT_CHARS,
        });
      }
      if (totalSkillsCount + 1 > MAX_SHARED_SKILLS_COUNT) {
        validationErrors.push({
          section: "skills",
          code: "too_many_skills",
          count: totalSkillsCount + 1,
          limit: MAX_SHARED_SKILLS_COUNT,
        });
      }
    }
  }

  return {
    ...preview,
    unmatchedRoleHeadings,
    siteRulesNonJsonWarning,
    validationErrors,
  };
}

export function parseGroupKnowledgeMarkdown(
  raw: string,
  members: GroupMemberInfo[],
  filename = "import.md"
): ParseKnowledgeMarkdownResult {
  const normalized = normalizeMarkdownText(raw);
  if (!normalized.trim()) {
    return {
      ok: false,
      fatalError: { code: "empty_file" },
      warnings: [],
    };
  }

  const lines = normalized.split("\n");
  const warnings: ParserWarning[] = [];
  const preambleLines: string[] = [];

  type SectionCapture = {
    kind: "recognized" | "unknown";
    key: KnowledgeSectionKey | null;
    heading: string;
    lines: string[];
  };

  const captures: SectionCapture[] = [];
  let current: SectionCapture | null = null;
  let activeFence: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const fence = isFenceLine(trimmed);
    if (fence) {
      if (!activeFence) {
        activeFence = fence[0];
      } else if (trimmed.startsWith(activeFence.repeat(3))) {
        activeFence = null;
      }
    }

    if (!activeFence) {
      const h12 = line.match(/^#{1,2}\s+(.+?)\s*$/);
      if (h12 && !line.startsWith("###")) {
        const headingText = h12[1].trim();
        const sectionKey = classifySectionHeading(headingText);
        if (sectionKey) {
          current = { kind: "recognized", key: sectionKey, heading: headingText, lines: [] };
        } else {
          current = { kind: "unknown", key: null, heading: headingText, lines: [] };
        }
        captures.push(current);
        continue;
      }
    }

    if (current) {
      current.lines.push(line);
    } else {
      preambleLines.push(line);
    }
  }

  const recognizedCaptures = captures.filter((c) => c.kind === "recognized" && c.key !== null);
  if (recognizedCaptures.length === 0) {
    return {
      ok: false,
      fatalError: { code: "no_recognized_sections" },
      warnings,
    };
  }

  if (preambleLines.join("\n").trim().length > 0) {
    warnings.push({ code: "preamble_text" });
  }

  const counts: Record<KnowledgeSectionKey, number> = {
    context: 0,
    skills: 0,
    roles: 0,
    siteRules: 0,
  };
  for (const cap of recognizedCaptures) {
    if (cap.key) counts[cap.key] += 1;
  }

  const presentSections: Record<KnowledgeSectionKey, boolean> = {
    context: false,
    skills: false,
    roles: false,
    siteRules: false,
  };
  const duplicateSections: Record<KnowledgeSectionKey, boolean> = {
    context: false,
    skills: false,
    roles: false,
    siteRules: false,
  };
  const rawSections: Record<KnowledgeSectionKey, string> = {
    context: "",
    skills: "",
    roles: "",
    siteRules: "",
  };

  const duplicateWarned = new Set<KnowledgeSectionKey>();
  for (const cap of captures) {
    if (cap.kind === "unknown") {
      warnings.push({ code: "unknown_heading", heading: cap.heading });
      continue;
    }
    const key = cap.key!;
    if (counts[key] > 1) {
      duplicateSections[key] = true;
      if (!duplicateWarned.has(key)) {
        duplicateWarned.add(key);
        warnings.push({ code: "duplicate_heading", heading: cap.heading, section: key });
      }
      continue;
    }
    presentSections[key] = true;
    const joined = cap.lines.join("\n");
    rawSections[key] = key === "siteRules" ? parseSiteRulesSection(joined) : joined.trim();
  }

  const initialPreview: KnowledgeImportPreviewState = {
    filename,
    presentSections,
    duplicateSections,
    rawSections,
    parserWarnings: warnings,
    unmatchedRoleHeadings: [],
    siteRulesNonJsonWarning: false,
    validationErrors: [],
  };

  return {
    ok: true,
    preview: validatePreviewSections(initialPreview, members),
  };
}

export function applyPreviewToKnowledgeDrafts(
  preview: KnowledgeImportPreviewState,
  current: {
    contextDraft: string;
    skillsDraft: GroupSharedSkill[];
    rolesDraft: GroupMemberRole[];
    adaptersJsonDraft: string;
  },
  members: GroupMemberInfo[],
  nowMs: number = Date.now()
): {
  contextDraft: string;
  skillsDraft: GroupSharedSkill[];
  rolesDraft: GroupMemberRole[];
  adaptersJsonDraft: string;
  siteRulesAppliedToAdapters: boolean;
} {
  const contextDraft = preview.presentSections.context
    ? preview.rawSections.context.trim()
    : current.contextDraft;

  const skillsDraft = preview.presentSections.skills
    ? parseSkillsSection(preview.rawSections.skills).map((sk, idx) => ({
        id: `skill_${nowMs}_${idx}`,
        name: sk.name,
        description: sk.description,
        content: sk.content,
        enabled: true,
      }))
    : current.skillsDraft.map((s) => ({ ...s }));

  let rolesDraft = current.rolesDraft.map((r) => ({
    member: { ...r.member },
    role: r.role,
    cueAgentUid: r.cueAgentUid ?? null,
  }));
  if (preview.presentSections.roles) {
    const parsedRoles = parseRolesSection(preview.rawSections.roles, members);
    for (const r of parsedRoles.matched) {
      const existing = rolesDraft.find((item) => sameAccountKey(item.member, r.member));
      if (existing) {
        existing.role = r.role;
      } else {
        rolesDraft.push({
          member: { ...r.member },
          role: r.role,
          cueAgentUid: null,
        });
      }
    }
  }

  let adaptersJsonDraft = current.adaptersJsonDraft;
  let siteRulesAppliedToAdapters = false;
  if (preview.presentSections.siteRules) {
    const siteText = preview.rawSections.siteRules.trim();
    if (isSiteRulesProse(siteText)) {
      const targetIdx = skillsDraft.findIndex(
        (s) => s.name.trim().toLowerCase() === SITE_RULES_SKILL_NAME.toLowerCase()
      );
      if (targetIdx >= 0) {
        skillsDraft[targetIdx] = {
          ...skillsDraft[targetIdx],
          content: siteText,
          enabled: true,
        };
      } else {
        skillsDraft.push({
          id: `skill_${nowMs}_site_rules`,
          name: SITE_RULES_SKILL_NAME,
          description: "",
          content: siteText,
          enabled: true,
        });
      }
    } else {
      adaptersJsonDraft = siteText;
      siteRulesAppliedToAdapters = true;
    }
  }

  return {
    contextDraft,
    skillsDraft,
    rolesDraft,
    adaptersJsonDraft,
    siteRulesAppliedToAdapters,
  };
}

export function generateKnowledgeTemplateMarkdown(
  groupName?: string,
  members: GroupMemberInfo[] = []
): string {
  const cleanGroup = groupName?.trim() || "Tim";
  const rolesBody =
    members.length > 0
      ? members
          .slice(0, 3)
          .map(
            (m, idx) =>
              `### ${m.alias}\n${
                idx === 0
                  ? "Koordinator utama dan pengulas akhir."
                  : idx === 1
                    ? "Implementasi teknis dan pengujian."
                    : "Verifikasi kualitas dan dokumentasi."
              }`
          )
          .join("\n\n")
      : "";

  const parts = [
    `## Konteks Bersama`,
    `Grup "${cleanGroup}" berfokus pada eksekusi tugas yang ringkas, terukur, dan terverifikasi.`,
    ``,
    `## Keahlian Bersama`,
    `### Ringkas dan Langsung`,
    `Berikan kesimpulan utama terlebih dahulu, diikuti langkah teknis yang dapat langsung dijalankan.`,
    ``,
    `### Validasi Sebelum Selesai`,
    `Selalu periksa kasus batas dan verifikasi hasil sebelum menyatakan pekerjaan selesai.`,
    ``,
    `## Peran & Sesi`,
    ...(rolesBody ? [rolesBody, ``] : [``]),
    `## Aturan Situs`,
    `\`\`\`json`,
    `[]`,
    `\`\`\``,
  ];

  return parts.join("\n");
}
