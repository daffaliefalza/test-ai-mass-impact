require("dotenv").config();
const express = require("express");
const { PrismaClient } = require("@prisma/client");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const app = express();
const prisma = new PrismaClient();
const port = 4000;

app.use(cors());
app.use(express.json());

// ==========================================
// 1. API DAFTAR (Viral Loop + Sertifikasi)
// ==========================================
app.post("/daftar", async (req, res) => {
  const { nama, email, password, KodeDariTeman } = req.body;

  // Hash password
  const hashedPassword = await bcrypt.hash(password, 10);

  try {
    // A. Generate Kode Referral Unik
    const kodeReferralBaru =
      nama.split(" ")[0].toUpperCase() +
      Math.floor(1000 + Math.random() * 9000);

    // B. Generate Nomor Sertifikat Unik (Poin B.4 tugasmu)
    const noSertifikatBaru = `CERT-AI-2026-${Math.floor(
      100000 + Math.random() * 900000
    )}`;

    // C. Cari ID Pengajak (Attribution Tracking)
    let idPengajak = null;
    if (KodeDariTeman) {
      const userPengajak = await prisma.user.findUnique({
        where: { kodeReferral: KodeDariTeman },
      });
      if (userPengajak) idPengajak = userPengajak.id;
    }

    // D. Simpan ke PostgreSQL
    const userBaru = await prisma.user.create({
      data: {
        nama,
        email,
        password: hashedPassword,
        kodeReferral: kodeReferralBaru,
        noSertifikat: noSertifikatBaru,
        pengajakId: idPengajak,
      },
    });

    res.status(201).json({
      pesan: "Pendaftaran Berhasil",
      data: {
        id: userBaru.id,
        nama: userBaru.nama,
        email: userBaru.email,
        kodeReferral: userBaru.kodeReferral,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(400).json({
      pesan: "Gagal mendaftar. Email mungkin sudah digunakan.",
      error: error.message,
    });
  }
});

app.post("/login", async (req, res) => {
  const { email, password } = req.body;

  try {
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return res.status(401).json({
        pesan: "Email atau password salah",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      return res.status(401).json({
        pesan: "Email atau password salah",
      });
    }

    // Generate JWT
    const token = jwt.sign(
      {
        userId: user.id,
        email: user.email,
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      pesan: "Login berhasil",
      token,
      user: {
        id: user.id,
        nama: user.nama,
        email: user.email,
        kodeReferral: user.kodeReferral,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 2. API CEK TEMAN (Hitung Referral)
// ==========================================
app.get("/cek-referral/:id", async (req, res) => {
  const { id } = req.params;

  try {
    const daftarTeman = await prisma.user.findMany({
      where: { pengajakId: parseInt(id) },
    });

    res.json({
      total_diajak: daftarTeman.length,
      status_bonus:
        daftarTeman.length >= 3
          ? "Unlock Premium!"
          : `Kurang ${3 - daftarTeman.length} teman lagi`,
      list_teman: daftarTeman,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 3. API PROFIL PUBLIK (SEO-Friendly)
// ==========================================
app.get("/profil/:kode", async (req, res) => {
  const { kode } = req.params;

  try {
    const profile = await prisma.user.findUnique({
      where: { kodeReferral: kode },
      select: {
        nama: true,
        createdAt: true,
        noSertifikat: true,
        _count: { select: { yangDiajak: true } },
      },
    });

    if (!profile)
      return res.status(404).json({ pesan: "Profil tidak ditemukan" });

    res.json({
      meta: {
        title: `${profile.nama} - AI Certified Professional`,
        description: `Sertifikat Digital resmi atas nama ${profile.nama}.`,
      },
      data: {
        nama: profile.nama,
        no_sertifikat: profile.noSertifikat,
        total_impact: profile._count.yangDiajak,
        badge: profile._count.yangDiajak >= 3 ? "AI Evangelist" : "AI Learner",
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 4. API VERIFIKASI (Verifiable Credentials)
// ==========================================
app.get("/verifikasi/:nomor", async (req, res) => {
  const { nomor } = req.params;

  try {
    const user = await prisma.user.findUnique({
      where: { noSertifikat: nomor },
    });

    if (!user) {
      return res
        .status(404)
        .json({ valid: false, pesan: "Sertifikat tidak valid/palsu!" });
    }

    res.json({
      valid: true,
      pesan: "Sertifikat Terverifikasi Asli",
      data: {
        nama_pemilik: user.nama,
        nomor_sertifikat: user.noSertifikat,
        tanggal_terbit: user.createdAt,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 5. API LEADERBOARD (Poin C: Monitoring Top Influencer)
// ==========================================
app.get("/leaderboard", async (req, res) => {
  try {
    const topInfluencers = await prisma.user.findMany({
      select: {
        nama: true,
        kodeReferral: true,
        _count: { select: { yangDiajak: true } },
      },
      orderBy: {
        yangDiajak: { _count: "desc" },
      },
      take: 10, // Mengambil 10 besar
    });

    res.json({
      pesan: "Top 10 Influencer Pelatihan AI Korporat",
      data: topInfluencers,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 6. API LIHAT SEMUA USER (Monitoring)
// ==========================================
app.get("/semua-user", async (req, res) => {
  const users = await prisma.user.findMany({
    include: { pengajak: { select: { nama: true } } },
  });
  res.json(users);
});

app.listen(port, () => {
  console.log(`=========================================`);
  console.log(`SERVER AKTIF: http://localhost:${port}`);
  console.log(`Fitur: Referral, SEO, Sertifikasi, & Leaderboard Aktif!`);
  console.log(`=========================================`);
});
