import assert from "node:assert/strict";
import {
  applyPreviewToKnowledgeDrafts,
  generateKnowledgeTemplateMarkdown,
  MAX_IMPORT_FILE_BYTES,
  parseGroupKnowledgeMarkdown,
  parseRolesSection,
  parseSkillsSection,
  validateImportFileMeta,
} from "../src/groupKnowledgeMarkdown.ts";

const karyawaAryaMembers = [
  { member: { providerId: "muse", uuid: "u1" }, alias: "aryamediafile@gmail.com" },
  { member: { providerId: "muse", uuid: "u2" }, alias: "pagarnusaturirejo@gmail.com" },
  { member: { providerId: "muse", uuid: "u3" }, alias: "oirokeh@gmail.com" },
  { member: { providerId: "muse", uuid: "u4" }, alias: "pagarnusademakkota@gmail.com" },
  { member: { providerId: "muse", uuid: "u5" }, alias: "aryabackup080@gmail.com" },
  { member: { providerId: "muse", uuid: "u6" }, alias: "apip62204@gmail.com" },
];

const results = [];
function runCase(id, name, fn) {
  try {
    fn();
    results.push({ id, name, status: "PASS" });
    console.log(`PASS [${id}] ${name}`);
  } catch (err) {
    results.push({ id, name, status: "FAIL", error: String(err) });
    console.error(`FAIL [${id}] ${name}:`, err);
  }
}

runCase(1, "Full 4-section Karyawan Arya fixture with 6 email roles", () => {
  const md = `# Konteks Bersama
Proyek Karyawan Arya berjalan pada stack Tauri + Rust + TypeScript dengan fokus stabilitas produksi.

## Keahlian Bersama
### Analisis Akar Masalah
Selalu cari penyebab akar masalah sebelum menulis patch.

### Kode Minimalis
Hindari over-engineering dan gunakan fungsi bawaan.

## Peran & Sesi
### aryamediafile@gmail.com
Koordinator arsitektur dan pengambil keputusan akhir.

### pagarnusaturirejo@gmail.com
Pengembangan frontend dan interaksi pengguna.

### oirokeh@gmail.com
Pengujian otomatis dan validasi build.

### pagarnusademakkota@gmail.com
Keamanan, audit izin, dan sanitasi input.

### aryabackup080@gmail.com
Integrasi backend dan manajemen penyimpanan.

### apip62204@gmail.com
Dokumentasi teknis dan pelaporan rilis.

## Aturan Situs
\`\`\`json
[
  {
    "id": "muse",
    "name": "Muse Custom",
    "hostPatterns": ["muse.ai"],
    "composerSelectors": ["textarea"],
    "preferEnterSubmit": false
  }
]
\`\`\`
`;
  const res = parseGroupKnowledgeMarkdown(md, karyawaAryaMembers, "karyawan-arya.md");
  assert.equal(res.ok, true);
  assert.equal(res.preview.parserWarnings.length, 0);
  assert.equal(res.preview.unmatchedRoleHeadings.length, 0);
  assert.equal(res.preview.validationErrors.length, 0);
  assert.equal(res.preview.siteRulesNonJsonWarning, false);

  const applied = applyPreviewToKnowledgeDrafts(
    res.preview,
    { contextDraft: "", skillsDraft: [], rolesDraft: [], adaptersJsonDraft: "" },
    karyawaAryaMembers,
    1700000000000
  );
  assert.match(applied.contextDraft, /Karyawan Arya/);
  assert.equal(applied.skillsDraft.length, 2);
  assert.equal(applied.skillsDraft[0].name, "Analisis Akar Masalah");
  assert.equal(applied.skillsDraft[1].name, "Kode Minimalis");
  assert.equal(applied.rolesDraft.length, 6);
  assert.equal(applied.rolesDraft[0].member.uuid, "u1");
  assert.equal(applied.rolesDraft[5].member.uuid, "u6");
  assert.match(applied.adaptersJsonDraft, /"id": "muse"/);
});

runCase(2, "Partial 2-section file preserves the other 2 existing fields", () => {
  const md = `## Konteks Bersama
Konteks baru dari file.

## Aturan Situs
\`\`\`json
[]
\`\`\`
`;
  const res = parseGroupKnowledgeMarkdown(md, karyawaAryaMembers);
  assert.equal(res.ok, true);
  assert.equal(res.preview.presentSections.context, true);
  assert.equal(res.preview.presentSections.skills, false);
  assert.equal(res.preview.presentSections.roles, false);
  assert.equal(res.preview.presentSections.siteRules, true);

  const oldSkills = [{ id: "s_old", name: "Lama", description: "", content: "Isi lama", enabled: true }];
  const oldRoles = [{ member: { providerId: "muse", uuid: "u1" }, role: "Peran lama", cueAgentUid: null }];
  const applied = applyPreviewToKnowledgeDrafts(
    res.preview,
    {
      contextDraft: "Konteks lama",
      skillsDraft: oldSkills,
      rolesDraft: oldRoles,
      adaptersJsonDraft: "[{\"id\":\"old\"}]",
    },
    karyawaAryaMembers,
    1700000000000
  );
  assert.equal(applied.contextDraft, "Konteks baru dari file.");
  assert.deepEqual(applied.skillsDraft, oldSkills);
  assert.deepEqual(applied.rolesDraft, oldRoles);
  assert.equal(applied.adaptersJsonDraft, "[]");
});

runCase(3, "Unknown heading emits warning and its content is excluded", () => {
  const md = `## Konteks Bersama
Konteks valid.

## Catatan Bebas
Isi catatan bebas yang tidak boleh masuk ke bidang mana pun.
`;
  const res = parseGroupKnowledgeMarkdown(md, karyawaAryaMembers);
  assert.equal(res.ok, true);
  assert.equal(
    res.preview.parserWarnings.some((w) => w.code === "unknown_heading" && w.heading === "Catatan Bebas"),
    true
  );
  assert.equal(res.preview.rawSections.context, "Konteks valid.");
  assert.equal(res.preview.rawSections.skills, "");
  assert.equal(res.preview.rawSections.roles, "");
  assert.equal(res.preview.rawSections.siteRules, "");
});

runCase(4, "Duplicate section heading rejects that section with warning", () => {
  const md = `## Konteks Bersama
Konteks pertama.

## Shared Context
Konteks kedua.

## Keahlian Bersama
### Ringkas
Jawab ringkas.
`;
  const res = parseGroupKnowledgeMarkdown(md, karyawaAryaMembers);
  assert.equal(res.ok, true);
  assert.equal(res.preview.duplicateSections.context, true);
  assert.equal(res.preview.presentSections.context, false);
  assert.equal(res.preview.presentSections.skills, true);
  assert.equal(
    res.preview.parserWarnings.some((w) => w.code === "duplicate_heading" && w.section === "context"),
    true
  );
  const applied = applyPreviewToKnowledgeDrafts(
    res.preview,
    { contextDraft: "Konteks bertahan", skillsDraft: [], rolesDraft: [], adaptersJsonDraft: "" },
    karyawaAryaMembers
  );
  assert.equal(applied.contextDraft, "Konteks bertahan");
});

runCase(5, "Skills section without level-3 heading becomes single 'Keahlian bersama' skill", () => {
  const md = `## Keahlian Bersama
Selalu gunakan Bahasa Indonesia yang jelas dan sertakan bukti verifikasi.
`;
  const res = parseGroupKnowledgeMarkdown(md, karyawaAryaMembers);
  assert.equal(res.ok, true);
  const skills = parseSkillsSection(res.preview.rawSections.skills);
  assert.equal(skills.length, 1);
  assert.equal(skills[0].name, "Keahlian bersama");
  assert.match(skills[0].content, /Bahasa Indonesia/);
});

runCase(6, "Unmatched role email emits warning and creates no phantom role", () => {
  const md = `## Peran & Sesi
### aryamediafile@gmail.com
Ketua tim.

### orangasing@example.com
Peran hantu yang tidak boleh masuk.
`;
  const res = parseGroupKnowledgeMarkdown(md, karyawaAryaMembers);
  assert.equal(res.ok, true);
  assert.deepEqual(res.preview.unmatchedRoleHeadings, ["orangasing@example.com"]);
  const roles = parseRolesSection(res.preview.rawSections.roles, karyawaAryaMembers);
  assert.equal(roles.matched.length, 1);
  assert.equal(roles.matched[0].member.uuid, "u1");
});

runCase(7, "Shared context >= 8001 chars triggers validation error", () => {
  const longText = "A".repeat(8001);
  const md = `## Konteks Bersama\n${longText}\n`;
  const res = parseGroupKnowledgeMarkdown(md, karyawaAryaMembers);
  assert.equal(res.ok, true);
  assert.equal(
    res.preview.validationErrors.some((e) => e.code === "context_too_long" && e.count === 8001 && e.limit === 8000),
    true
  );
});

runCase(8, "Empty file and file with no recognized headings are rejected", () => {
  const emptyRes = parseGroupKnowledgeMarkdown("   \r\n  ", karyawaAryaMembers);
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.fatalError.code, "empty_file");

  const noHeadingRes = parseGroupKnowledgeMarkdown("Teks biasa tanpa judul apapun.\n## Judul Lain\nIsi.", karyawaAryaMembers);
  assert.equal(noHeadingRes.ok, false);
  assert.equal(noHeadingRes.fatalError.code, "no_recognized_sections");
});

runCase(9, "CRLF + UTF-8 BOM parses identically to LF without BOM", () => {
  const lf = `# Konteks Bersama\nIsi konteks.\n\n## Keahlian Bersama\n### Uji\nIsi uji.\n`;
  const crlfBom = "\uFEFF" + lf.replace(/\n/g, "\r\n");
  const resLf = parseGroupKnowledgeMarkdown(lf, karyawaAryaMembers);
  const resBom = parseGroupKnowledgeMarkdown(crlfBom, karyawaAryaMembers);
  assert.equal(resLf.ok, true);
  assert.equal(resBom.ok, true);
  assert.deepEqual(resBom.preview.rawSections, resLf.preview.rawSections);
  assert.deepEqual(resBom.preview.presentSections, resLf.preview.presentSections);
});

runCase(10, "Generated template round-trips with zero warnings and zero validation errors", () => {
  const tpl = generateKnowledgeTemplateMarkdown("Karyawan Arya", karyawaAryaMembers);
  const res = parseGroupKnowledgeMarkdown(tpl, karyawaAryaMembers, "template-pengetahuan-grup.md");
  assert.equal(res.ok, true);
  assert.equal(res.preview.parserWarnings.length, 0);
  assert.equal(res.preview.unmatchedRoleHeadings.length, 0);
  assert.equal(res.preview.siteRulesNonJsonWarning, false);
  assert.equal(res.preview.validationErrors.length, 0);
  assert.equal(res.preview.presentSections.context, true);
  assert.equal(res.preview.presentSections.skills, true);
  assert.equal(res.preview.presentSections.roles, true);
  assert.equal(res.preview.presentSections.siteRules, true);

  // Also verify file meta validation
  assert.equal(validateImportFileMeta("ok.md", 1024).ok, true);
  assert.equal(validateImportFileMeta("bad.pdf", 1024).ok, false);
  assert.equal(validateImportFileMeta("big.md", MAX_IMPORT_FILE_BYTES + 1).ok, false);
});

const failed = results.filter((r) => r.status === "FAIL");
console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
if (failed.length > 0) process.exit(1);
