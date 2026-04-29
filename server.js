const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const sqlite3 = require("sqlite3").verbose();

const app = express();
const PORT = process.env.PORT || 3000;

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const UPLOAD_DIR = path.join(ROOT, "uploads");
const DB_PATH = path.join(ROOT, "db.sqlite");

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const db = new sqlite3.Database(DB_PATH);

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve(this);
    });
  });
}

function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

async function initDatabase() {
  await dbRun(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS surat (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jenis TEXT NOT NULL CHECK (jenis IN ('MASUK','KELUAR')),
      nomor_surat TEXT NOT NULL,
      tanggal_surat TEXT NOT NULL,
      tanggal_terima TEXT NOT NULL,
      perihal TEXT NOT NULL,
      asal_tujuan TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Baru',
      disposisi TEXT DEFAULT '',
      keterangan TEXT DEFAULT '',
      file_name TEXT DEFAULT '',
      file_path TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const admin = await dbGet(`SELECT id FROM users WHERE username = ?`, ["admin"]);
  if (!admin) {
    const hash = await bcrypt.hash("admin123", 10);
    await dbRun(
      `INSERT INTO users (username, password_hash, name, role) VALUES (?, ?, ?, ?)`,
      ["admin", hash, "Administrator", "admin"]
    );
    console.log("Default user created: admin / admin123");
  }
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    cb(null, `${Date.now()}-${safeName}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedMime = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp"
    ];
    if (allowedMime.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("File harus PDF / JPG / PNG / WEBP"));
    }
  }
});

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    secret: "eoffice-kecamatan-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true
    }
  })
);

app.use("/uploads", express.static(UPLOAD_DIR));
app.use(express.static(PUBLIC_DIR));

function requireAuth(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  next();
}

function cleanText(value) {
  return String(value || "").trim();
}

function mapSurat(row) {
  return {
    ...row,
    file_url: row.file_path ? `/uploads/${row.file_path}` : ""
  };
}

app.get("/", (req, res) => {
  if (req.session.user) {
    return res.redirect("/dashboard.html");
  }
  return res.redirect("/login.html");
});

app.get("/api/me", requireAuth, (req, res) => {
  res.json({
    user: req.session.user
  });
});

app.post("/api/login", async (req, res) => {
  try {
    const username = cleanText(req.body.username);
    const password = cleanText(req.body.password);

    if (!username || !password) {
      return res.status(400).json({ message: "Username dan password wajib diisi" });
    }

    const user = await dbGet(`SELECT * FROM users WHERE username = ?`, [username]);

    if (!user) {
      return res.status(401).json({ message: "Login gagal" });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ message: "Login gagal" });
    }

    req.session.user = {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role
    };

    res.json({
      message: "Login berhasil",
      user: req.session.user
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Terjadi kesalahan server" });
  }
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.json({ message: "Logout berhasil" });
  });
});

app.get("/api/stats", requireAuth, async (req, res) => {
  try {
    const total = await dbGet(`SELECT COUNT(*) AS total FROM surat`);
    const masuk = await dbGet(`SELECT COUNT(*) AS total FROM surat WHERE jenis = 'MASUK'`);
    const keluar = await dbGet(`SELECT COUNT(*) AS total FROM surat WHERE jenis = 'KELUAR'`);
    const hariIni = await dbGet(`
      SELECT COUNT(*) AS total
      FROM surat
      WHERE date(created_at) = date('now', 'localtime')
    `);

    res.json({
      total: total.total,
      masuk: masuk.total,
      keluar: keluar.total,
      hari_ini: hariIni.total
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Gagal mengambil statistik" });
  }
});

app.get("/api/surat", requireAuth, async (req, res) => {
  try {
    const jenis = cleanText(req.query.jenis).toUpperCase();
    const q = cleanText(req.query.q);
    const page = Math.max(parseInt(req.query.page || "1", 10), 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit || "10", 10), 1), 100);
    const offset = (page - 1) * limit;

    let where = " WHERE 1=1 ";
    const params = [];

    if (jenis === "MASUK" || jenis === "KELUAR") {
      where += " AND jenis = ? ";
      params.push(jenis);
    }

    if (q) {
      where += `
        AND (
          nomor_surat LIKE ? OR
          perihal LIKE ? OR
          asal_tujuan LIKE ? OR
          status LIKE ? OR
          disposisi LIKE ?
        )
      `;
      const like = `%${q}%`;
      params.push(like, like, like, like, like);
    }

    const totalRow = await dbGet(`SELECT COUNT(*) AS total FROM surat ${where}`, params);
    const rows = await dbAll(
      `
      SELECT *
      FROM surat
      ${where}
      ORDER BY date(tanggal_surat) DESC, id DESC
      LIMIT ? OFFSET ?
      `,
      [...params, limit, offset]
    );

    res.json({
      items: rows.map(mapSurat),
      total: totalRow.total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalRow.total / limit))
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Gagal mengambil data surat" });
  }
});

app.get("/api/surat/:id", requireAuth, async (req, res) => {
  try {
    const row = await dbGet(`SELECT * FROM surat WHERE id = ?`, [req.params.id]);
    if (!row) return res.status(404).json({ message: "Data tidak ditemukan" });
    res.json(mapSurat(row));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Gagal mengambil data" });
  }
});

function handleUpload(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (err) {
      return res.status(400).json({ message: err.message });
    }
    next();
  });
}

app.post("/api/surat", requireAuth, handleUpload, async (req, res) => {
  try {
    const jenis = cleanText(req.body.jenis).toUpperCase();
    const nomor_surat = cleanText(req.body.nomor_surat);
    const tanggal_surat = cleanText(req.body.tanggal_surat);
    const tanggal_terima = cleanText(req.body.tanggal_terima);
    const perihal = cleanText(req.body.perihal);
    const asal_tujuan = cleanText(req.body.asal_tujuan);
    const status = cleanText(req.body.status) || "Baru";
    const disposisi = cleanText(req.body.disposisi);
    const keterangan = cleanText(req.body.keterangan);

    if (!["MASUK", "KELUAR"].includes(jenis)) {
      return res.status(400).json({ message: "Jenis surat tidak valid" });
    }
    if (!nomor_surat || !tanggal_surat || !tanggal_terima || !perihal || !asal_tujuan) {
      return res.status(400).json({ message: "Lengkapi semua field wajib" });
    }

    const file_name = req.file ? req.file.originalname : "";
    const file_path = req.file ? req.file.filename : "";

    await dbRun(
      `
      INSERT INTO surat
      (jenis, nomor_surat, tanggal_surat, tanggal_terima, perihal, asal_tujuan, status, disposisi, keterangan, file_name, file_path)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        jenis,
        nomor_surat,
        tanggal_surat,
        tanggal_terima,
        perihal,
        asal_tujuan,
        status,
        disposisi,
        keterangan,
        file_name,
        file_path
      ]
    );

    res.json({ message: "Data berhasil ditambahkan" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Gagal menambah data" });
  }
});

app.put("/api/surat/:id", requireAuth, handleUpload, async (req, res) => {
  try {
    const existing = await dbGet(`SELECT * FROM surat WHERE id = ?`, [req.params.id]);
    if (!existing) return res.status(404).json({ message: "Data tidak ditemukan" });

    const jenis = cleanText(req.body.jenis).toUpperCase();
    const nomor_surat = cleanText(req.body.nomor_surat);
    const tanggal_surat = cleanText(req.body.tanggal_surat);
    const tanggal_terima = cleanText(req.body.tanggal_terima);
    const perihal = cleanText(req.body.perihal);
    const asal_tujuan = cleanText(req.body.asal_tujuan);
    const status = cleanText(req.body.status) || "Baru";
    const disposisi = cleanText(req.body.disposisi);
    const keterangan = cleanText(req.body.keterangan);

    if (!["MASUK", "KELUAR"].includes(jenis)) {
      return res.status(400).json({ message: "Jenis surat tidak valid" });
    }
    if (!nomor_surat || !tanggal_surat || !tanggal_terima || !perihal || !asal_tujuan) {
      return res.status(400).json({ message: "Lengkapi semua field wajib" });
    }

    let file_name = existing.file_name;
    let file_path = existing.file_path;

    if (req.file) {
      if (existing.file_path) {
        const oldPath = path.join(UPLOAD_DIR, existing.file_path);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }
      file_name = req.file.originalname;
      file_path = req.file.filename;
    }

    await dbRun(
      `
      UPDATE surat
      SET jenis = ?, nomor_surat = ?, tanggal_surat = ?, tanggal_terima = ?, perihal = ?, asal_tujuan = ?, status = ?, disposisi = ?, keterangan = ?, file_name = ?, file_path = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
      `,
      [
        jenis,
        nomor_surat,
        tanggal_surat,
        tanggal_terima,
        perihal,
        asal_tujuan,
        status,
        disposisi,
        keterangan,
        file_name,
        file_path,
        req.params.id
      ]
    );

    res.json({ message: "Data berhasil diperbarui" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Gagal memperbarui data" });
  }
});

app.delete("/api/surat/:id", requireAuth, async (req, res) => {
  try {
    const row = await dbGet(`SELECT * FROM surat WHERE id = ?`, [req.params.id]);
    if (!row) return res.status(404).json({ message: "Data tidak ditemukan" });

    if (row.file_path) {
      const filePath = path.join(UPLOAD_DIR, row.file_path);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }

    await dbRun(`DELETE FROM surat WHERE id = ?`, [req.params.id]);

    res.json({ message: "Data berhasil dihapus" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Gagal menghapus data" });
  }
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: "Terjadi kesalahan server" });
});

initDatabase()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
  console.log(`Siap untuk ngrok di port ${PORT}`);
});
  })
  .catch((error) => {
    console.error("Gagal inisialisasi database:", error);
    process.exit(1);
  });