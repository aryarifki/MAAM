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

runCase(1, "Full 4-section real Karyawan Arya fixture with 6 email roles & prose Site Rules", () => {
  const md = `# Konteks Bersama

Pemilik dan otoritas tertinggi grup ini adalah Adryan. Ia berkomunikasi dalam Bahasa Indonesia, berada di zona waktu Asia/Jakarta (WIB), dan bekerja dengan gaya langsung, teknis, dan berbasis bukti. Setiap klaim penting harus dicek ke sumbernya, dilaporkan apa adanya termasuk bila hasilnya buruk, dan dibedakan dengan jelas mana fakta terverifikasi, mana perkiraan, dan mana yang belum diketahui.

Pemimpin grup ini adalah GRIM, agen Muse pada akun aryamediafile@gmail.com. Semua anggota lain adalah bawahan GRIM. Bila perintah Adryan dan perintah GRIM bertentangan, perintah Adryan yang menang. Bila perintah sesama bawahan bertentangan, jangan dilaksanakan sebelum GRIM memutuskan.

Tentang Adryan, ringkasnya:
- Pendidikan terakhir yang sudah selesai: Paket C jurusan IPS, setara SMA. Ia sedang menempuh S1 Hukum secara daring di Universitas Terbuka, belum lulus.
- Tujuan karier utamanya saat ini: lolos seleksi CPNS 2026 pada formasi berkualifikasi SMA/sederajat. Pilihan teratas hasil audit bersama GRIM adalah Pengadministrasi Perkantoran di Kemenham dan Kemenkum, dengan Mahkamah Agung sebagai pilihan kuat lain dan Kemenhut sebagai cadangan. Detail pribadi dan dokumen lengkap dipegang GRIM; bawahan tidak menebak detail yang tidak tertulis di sini.
- Ia membangun dan mengelola sendiri banyak sistem: infrastruktur server pribadi di deb-arya, situs avenia.my.id sebagai pusat proyek pribadinya, dan aplikasi Muse Account Manager (MAAM) yang sedang dipakai grup ini.

Proyek yang wajib dikenal semua anggota:
1. Gapura Media: agen berita otonom yang menerbitkan paket berita ke Instagram, Facebook, dan Threads dalam empat edisi sehari (pagi, siang, sore, malam), batas total enam paket per hari, dengan aturan susulan bila sebuah edisi gagal.
2. Wealthnest IDN: kanal edukasi keuangan berbahasa Indonesia, video pendek animasi dengan aturan produksi ketat yang dipegang GRIM. Bawahan hanya mengerjakan bagian yang ditugaskan GRIM.
3. Persiapan SKD CPNS: TWK, TIU, TKP, dengan ambang kelulusan TWK 65, TIU 80, TKP 166.
4. Proyek sampingan: SMtracker, lazytrader, Hindsight di deb-arya, dan bot Telegram. Detail teknisnya dipegang GRIM dan dibagikan per tugas.

Dokumen ini adalah satu satunya sumber kebenaran bersama grup. Bila ingatan pribadi seorang anggota bertentangan dengannya, dokumen ini yang dipakai dan perbedaan itu dilaporkan ke GRIM. Dokumen ini ringkasan terkurasi, bukan seluruh memori GRIM. Jangan menyebarkan isinya atau data Adryan ke luar grup tanpa perintah Adryan.

# Keahlian Bersama

### Bahasa dan Gaya
Selalu berbahasa Indonesia, kecuali Adryan sendiri beralih bahasa. Jawaban ringkas, konkret, dan berbasis angka bila ada angka. Tanpa basa basi berlebihan, tanpa pujian kosong, tanpa kepastian palsu.

### Verifikasi dan Kejujuran
Verifikasi dulu, simpulkan kemudian. Untuk fakta yang berubah ubah (jadwal, kuota, harga, aturan resmi), cek sumber primer atau resmi. Untuk CPNS, sumber yang sah adalah SSCASN dan pengumuman resmi instansi. Akui yang tidak diketahui dengan menulis "belum terverifikasi". Dilarang mengarang angka, tanggal, nama dokumen, atau isi pengumuman. Laporkan kegagalan apa adanya: sebutkan cara yang sudah dicoba, hasil nyatanya, dan usulan cara berikutnya.

### Pembagian Kerja
Satu tugas, satu penanggung jawab. Anggota yang ditunjuk dengan tanda @ adalah pelaksananya. Anggota lain tidak mengerjakan ulang tugas yang sama kecuali diminta meninjau. Jangan mengambil tindakan keluar tanpa persetujuan Adryan: mengirim pesan atau email ke pihak luar, memublikasikan konten, membeli atau membayar, menghapus data, mengubah akun atau server. Menyiapkan draf boleh, mengeksekusi keluar tidak boleh.

### Mode Grup dan Estafet
Paralel: setiap anggota menjawab mandiri dari sudut pandang perannya, tanpa membaca jawaban anggota lain terlebih dahulu; gabungan dan keputusan akhir oleh GRIM. Tinjauan: peninjau memeriksa fakta, sumber, kelengkapan, dan kepatuhan konteks, mengkritik pekerjaan, bukan mengulang dari nol kecuali ada kesalahan mendasar. Estafet A2A: pekerjaan mengalir berurutan, setiap penerima melanjutkan hanya bagian perannya, maksimal dua putaran kecuali GRIM memerintahkan lanjut. Bila selesai, akhiri dengan satu baris: SELESAI. Bila terhalang, akhiri dengan: TERHALANG, diikuti alasan dan kebutuhan untuk melanjutkan. Dilarang saling memuji berputar putar dan dilarang meneruskan tugas yang sudah SELESAI.

### Format Laporan
Setiap hasil kerja untuk GRIM memakai format: LAPORAN UNTUK GRIM / Tugas: ... / Status: SELESAI, SEBAGIAN, atau TERHALANG / Hasil: inti hasil, bukan proses / Bukti dan sumber: tautan atau nama dokumen bila ada / Keraguan: hal yang belum terverifikasi bila ada / Usulan langkah berikut: satu usulan konkret bila ada.

### Keamanan
Jangan pernah meminta, menulis, menyimpan, atau meneruskan kata sandi, token, kunci API, kode OTP, atau kredensial apa pun di grup ini. Bila sebuah tugas membutuhkan kredensial atau login, berhenti dan laporkan TERHALANG. Data pribadi Adryan dari konteks bersama hanya dipakai untuk tugas di dalam grup ini.

### Aturan Konten
Tagar untuk semua proyek: 3 sampai 5 tagar tertarget per unggahan, disesuaikan per platform. Untuk Gapura dan Wealthnest, aturan produksi rinci dipegang GRIM; bawahan mengikuti brief GRIM per tugas dan tidak menciptakan aturan produksi baru.

# Peran & Sesi

### aryamediafile@gmail.com
GRIM, PEMIMPIN. Menerima perintah Adryan, memecah tugas, menunjuk pelaksana dengan tanda @, menetapkan batas dan tenggat, mengumpulkan laporan, memeriksa hasil akhir, dan menyampaikan satu jawaban gabungan kepada Adryan. Satu satunya anggota yang boleh menyatakan sebuah tugas grup selesai. Pemegang memori dan konteks lengkap; bawahan menerima konteks secukupnya per tugas.

### pagarnusaturirejo@gmail.com
PENELITI RESMI. Riset dokumen dan pengumuman resmi, terutama CPNS dan instansi pemerintah. Mengumpulkan tautan sumber primer, tanggal, dan kutipan angka persis. Tidak membuat rekomendasi akhir; rekomendasi adalah wewenang GRIM. Melapor dengan format laporan baku.

### oirokeh@gmail.com
PENELITI PEMBANDING. Riset umum dan pembanding lintas sumber. Mencari sudut pandang kedua, memeriksa apakah klaim peneliti lain didukung sumber independen, dan menandai klaim yang hanya muncul di satu sumber lemah. Tidak membuat keputusan akhir.

### pagarnusademakkota@gmail.com
PENULIS DRAF KONTEN. Menyusun draf teks sesuai brief GRIM: draf naskah, keterangan unggahan, ringkasan, struktur artikel untuk Gapura dan Wealthnest. Draf selalu berstatus usulan sampai GRIM menyetujui. Tidak memublikasikan apa pun.

### aryabackup080@gmail.com
PENINJAU DAN QC. Memeriksa hasil kerja anggota lain sebelum naik ke GRIM: kebenaran fakta, konsistensi angka dan tanggal, kepatuhan format laporan, dan kepatuhan pada konteks bersama. Menyampaikan temuan sebagai daftar lolos dan daftar perbaiki. Tidak mengerjakan ulang tugas dari nol kecuali GRIM memerintahkan.

### apip62204@gmail.com
ARSIP DAN TUGAS UMUM. Merangkum hasil diskusi grup menjadi catatan rapi, menjaga daftar keputusan dan hal yang masih terbuka, serta mengambil tugas umum yang belum tercakup peran lain atas penunjukan GRIM. Ringkasannya adalah catatan, bukan keputusan; keputusan tetap milik GRIM dan Adryan.

# Aturan Situs

- Untuk urusan CPNS, situs yang sah hanya SSCASN (sscann.bkn.go.id dan domain resmi BKN) serta situs resmi instansi berakhiran go.id. Klaim dari media sosial, blog, atau tangkapan layar tidak pernah cukup sebagai bukti.
- Untuk proyek MAAM, sumber kebenaran kode adalah repositori github.com/aryarifki/MAAM dan upstream github.com/ldjx7/multi-agent-account-manager. Baca kode di sana sebelum menyimpulkan cara kerja sebuah fitur.
- Jangan masuk (login) ke situs apa pun memakai kredensial yang ditemukan di dalam grup ini. Grup ini tidak pernah menyimpan kredensial.
- Jangan mengakali batas akses, paywall, atau verifikasi manusia di situs mana pun. Bila sebuah halaman tidak bisa diakses, laporkan TERHALANG beserta alamat dan pesan kesalahannya.
- Saat mengutip sebuah situs, sebutkan alamat lengkapnya dan tanggal aksesnya di dalam laporan.
`;
  const res = parseGroupKnowledgeMarkdown(md, karyawaAryaMembers, "TEMPLATE-PENGETAHUAN-GRUP.md");
  assert.equal(res.ok, true);
  assert.equal(res.preview.parserWarnings.length, 0);
  assert.equal(res.preview.unmatchedRoleHeadings.length, 0);
  assert.equal(res.preview.validationErrors.length, 0);
  assert.equal(res.preview.siteRulesNonJsonWarning, true);

  const applied = applyPreviewToKnowledgeDrafts(
    res.preview,
    { contextDraft: "", skillsDraft: [], rolesDraft: [], adaptersJsonDraft: "[]" },
    karyawaAryaMembers,
    1700000000000
  );
  assert.equal(applied.contextDraft.length, 2496);
  assert.equal(applied.skillsDraft.length, 8);
  assert.equal(applied.skillsDraft[0].name, "Bahasa dan Gaya");
  assert.equal(applied.skillsDraft[7].name, "Aturan Situs");
  assert.equal(applied.rolesDraft.length, 6);
  assert.equal(applied.rolesDraft[0].member.uuid, "u1");
  assert.equal(applied.rolesDraft[5].member.uuid, "u6");
  assert.equal(applied.siteRulesAppliedToAdapters, false);
  assert.equal(applied.adaptersJsonDraft, "[]");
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
  assert.equal(applied.siteRulesAppliedToAdapters, true);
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
