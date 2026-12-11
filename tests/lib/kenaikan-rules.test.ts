import { describe, expect, it } from "vitest";
import { academicYearStart, ageAt, gradeFromSchool, isPromotionSeason, segmentLabel, suggestPromotion, type TransitionKey } from "@/lib/kenaikan-rules";

const isSuggested = (k: TransitionKey, g: { birthDate: string; school: string | null }, d: Date) => suggestPromotion(k, g, d).suggested;

const juli = new Date(2026, 6, 15);

describe("kalender tahun ajaran", () => {
  it("awal tahun ajaran = 1 Juli tahun berjalan (Juli–Des) atau tahun lalu (Jan–Jun)", () => {
    expect(academicYearStart(juli)).toEqual(new Date(2026, 6, 1));
    expect(academicYearStart(new Date(2027, 2, 1))).toEqual(new Date(2026, 6, 1));
  });
  it("pengingat hanya Juli–Agustus", () => {
    expect(isPromotionSeason(juli)).toBe(true);
    expect(isPromotionSeason(new Date(2026, 7, 31))).toBe(true);
    expect(isPromotionSeason(new Date(2026, 8, 1))).toBe(false);
  });
  it("usia dihitung tepat di hari ulang tahun", () => {
    expect(ageAt("2011-07-01", new Date(2026, 6, 1))).toBe(15);
    expect(ageAt("2011-07-02", new Date(2026, 6, 1))).toBe(14);
  });
});

describe("isSuggested", () => {
  it("Pra-Remaja: usia ≥ 15 per 1 Juli, atau tercatat kelas 9", () => {
    expect(isSuggested("pra-ke-remaja", { birthDate: "2011-06-30", school: null }, juli)).toBe(true);
    expect(isSuggested("pra-ke-remaja", { birthDate: "2012-01-01", school: "SMP 3 kelas 8" }, juli)).toBe(false);
    expect(isSuggested("pra-ke-remaja", { birthDate: "2012-01-01", school: "SMPN 1 Kelas 9" }, juli)).toBe(true);
  });
  it("Remaja → Pra-Nikah: lulus SLTA (kuliah/kerja/lulus), kelas 12 hanya Juli–Agustus, tanpa keterangan usia ≥ 18", () => {
    const nov = new Date(2026, 10, 9);
    expect(isSuggested("remaja-ke-pranikah", { birthDate: "2008-01-01", school: null }, juli)).toBe(true);
    expect(isSuggested("remaja-ke-pranikah", { birthDate: "2009-01-01", school: null }, juli)).toBe(false);
    expect(isSuggested("remaja-ke-pranikah", { birthDate: "2007-01-01", school: "SMA 2 kelas 11" }, juli)).toBe(false);
    expect(isSuggested("remaja-ke-pranikah", { birthDate: "2008-05-05", school: "SMA 2 kelas 12" }, juli)).toBe(true);
    expect(isSuggested("remaja-ke-pranikah", { birthDate: "2008-05-05", school: "SMA 2 kelas 12" }, nov)).toBe(false);
    expect(isSuggested("remaja-ke-pranikah", { birthDate: "2009-05-05", school: "Kuliah UNS semester 1" }, nov)).toBe(true);
    expect(isSuggested("remaja-ke-pranikah", { birthDate: "2009-05-05", school: "Bekerja di Solo" }, nov)).toBe(true);
  });
});

describe("kelas dari kolom sekolah", () => {
  it("mengenali kelas, kls, romawi, dan rombel", () => {
    expect(gradeFromSchool("SMPN 2 kelas 8")).toBe(8);
    expect(gradeFromSchool("SMP 1 Trucuk kls 9")).toBe(9);
    expect(gradeFromSchool("SMP N 3 Kelas VII")).toBe(7);
    expect(gradeFromSchool("SMPN 1 Cawas 9A")).toBe(9);
    expect(gradeFromSchool("SMP Muh IX B")).toBe(9);
  });
  it("nomor sekolah bukan kelas", () => {
    expect(gradeFromSchool("SMP N 9 Klaten")).toBeNull();
    expect(gradeFromSchool("SMP N 2 Cawas")).toBeNull();
    expect(gradeFromSchool(null)).toBeNull();
  });
});

describe("Pra-Remaja: hanya yang lulus kelas 9 yang naik", () => {
  const nov = new Date(2026, 10, 9);
  const s = (school: string | null, birthDate = "2011-03-01", d = juli) => suggestPromotion("pra-ke-remaja", { birthDate, school }, d);
  it("kelas 7 dan 8 tidak disarankan walau usianya sudah 15", () => {
    expect(s("SMPN 1 kelas 7")).toEqual({ suggested: false, reason: "tercatat kelas 7" });
    expect(s("SMPN 1 kelas 8").suggested).toBe(false);
  });
  it("kelas 9: disarankan di awal tahun ajaran (baru lulus), tidak di tengah tahun (masih duduk di kelas 9)", () => {
    expect(s("SMPN 1 kelas 9", "2012-01-01", juli).suggested).toBe(true);
    expect(s("SMPN 1 kelas 9", "2011-03-01", nov)).toEqual({ suggested: false, reason: "masih kelas 9 (naik Juli)" });
  });
  it("sudah tercatat SMA/SMK/MA atau kelas 10 → disarankan", () => {
    expect(s("SMA N 1 Cawas", "2012-01-01").suggested).toBe(true);
    expect(s("SMK Muh 2 Klaten", "2012-01-01").suggested).toBe(true);
    expect(s("SMA/K N 1 Pedan", "2012-01-01").suggested).toBe(true);
    expect(s("kelas 10", "2012-01-01").suggested).toBe(true);
    expect(s("MTs N 1 Klaten", "2012-01-01").suggested).toBe(false);
  });
  it("tanpa keterangan kelas → berdasarkan usia per 1 Juli", () => {
    expect(s("SMP N 2 Cawas", "2011-06-30")).toEqual({ suggested: true, reason: "usia 15 per 1 Juli" });
    expect(s(null, "2011-07-02").suggested).toBe(false);
  });
});

describe("Remaja → Pra-Nikah", () => {
  it("masih kelas 10–11 tidak disarankan walau usia sudah lewat", () => {
    expect(suggestPromotion("remaja-ke-pranikah", { birthDate: "2002-01-01", school: "SMK kelas 11" }, juli)).toEqual({ suggested: false, reason: "tercatat kelas 11" });
  });
});

describe("kenaikan Caberawit & Balita", () => {
  const nov = new Date(2026, 10, 14);
  const jul = new Date(2026, 6, 10);
  const s = (key: Parameters<typeof suggestPromotion>[0], birthDate: string, school: string | null, today = nov) => suggestPromotion(key, { birthDate, school }, today);

  it("kelas di SD dikenali, nomor sekolah tidak", () => {
    expect(gradeFromSchool("SDN 2 Cawas kelas 3")).toBe(3);
    expect(gradeFromSchool("Kelas VI")).toBe(6);
    expect(gradeFromSchool("6A")).toBe(6);
    expect(gradeFromSchool("SDN 2 Cawas")).toBeNull();
  });

  it("SD → Pra-Remaja: kelas 1–5 tidak, kelas 6 hanya Juli–Agustus, SMP ya, tanpa kelas usia ≥ 12", () => {
    expect(s("sd-ke-pra", "2013-01-01", "SDN 1 kelas 5").suggested).toBe(false);
    expect(s("sd-ke-pra", "2014-01-01", "SDN 1 kelas 6").suggested).toBe(false);
    expect(s("sd-ke-pra", "2014-01-01", "SDN 1 kelas 6", jul).suggested).toBe(true);
    expect(s("sd-ke-pra", "2015-01-01", "SMPN 3 Klaten").suggested).toBe(true);
    expect(s("sd-ke-pra", "2014-03-01", null)).toEqual({ suggested: true, reason: "usia 12 per 1 Juli" });
    expect(s("sd-ke-pra", "2015-03-01", null).suggested).toBe(false);
  });

  it("PAUD/TK → SD: tercatat SD/MI ya, masih TK di luar Juli tidak, tanpa keterangan usia ≥ 6", () => {
    expect(s("paud-ke-sd", "2020-01-01", "MI Muhammadiyah").suggested).toBe(true);
    expect(s("paud-ke-sd", "2020-01-01", "TK Aisyiyah").suggested).toBe(false);
    expect(s("paud-ke-sd", "2020-01-01", null).suggested).toBe(true);
    expect(s("paud-ke-sd", "2021-01-01", null).suggested).toBe(false);
  });

  it("Balita → PAUD/TK: tercatat PAUD ya, tanpa keterangan usia ≥ 4", () => {
    expect(s("balita-ke-paud", "2024-01-01", "PAUD Melati").suggested).toBe(true);
    expect(s("balita-ke-paud", "2022-03-01", null).suggested).toBe(true);
    expect(s("balita-ke-paud", "2023-03-01", null).suggested).toBe(false);
  });

  it("label segmen tanpa kategori", () => {
    expect(segmentLabel({ jenjang: "Pra-Remaja", kategori: null })).toBe("Pra-Remaja");
    expect(segmentLabel({ jenjang: "Caberawit", kategori: "SD" })).toBe("Caberawit SD");
  });
});
