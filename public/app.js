const API = "";

const state = {
  page: 1,
  limit: 10,
  totalPages: 1,
  search: "",
  jenis: ""
};

const el = {
  welcomeText: document.getElementById("welcomeText"),
  statTotal: document.getElementById("statTotal"),
  statMasuk: document.getElementById("statMasuk"),
  statKeluar: document.getElementById("statKeluar"),
  statHariIni: document.getElementById("statHariIni"),
  suratTable: document.getElementById("suratTable"),
  pageInfo: document.getElementById("pageInfo"),
  prevPage: document.getElementById("prevPage"),
  nextPage: document.getElementById("nextPage"),
  addBtn: document.getElementById("addBtn"),
  refreshBtn: document.getElementById("refreshBtn"),
  logoutBtn: document.getElementById("logoutBtn"),
  searchInput: document.getElementById("searchInput"),
  searchBtn: document.getElementById("searchBtn"),
  filterJenis: document.getElementById("filterJenis"),
  navMasuk: document.getElementById("navMasuk"),
  navKeluar: document.getElementById("navKeluar"),
  suratModal: document.getElementById("suratModal"),
  closeModal: document.getElementById("closeModal"),
  cancelBtn: document.getElementById("cancelBtn"),
  modalTitle: document.getElementById("modalTitle"),
  suratForm: document.getElementById("suratForm"),
  formMessage: document.getElementById("formMessage"),
  suratId: document.getElementById("suratId"),
  jenis: document.getElementById("jenis"),
  nomor_surat: document.getElementById("nomor_surat"),
  tanggal_surat: document.getElementById("tanggal_surat"),
  tanggal_terima: document.getElementById("tanggal_terima"),
  perihal: document.getElementById("perihal"),
  asal_tujuan: document.getElementById("asal_tujuan"),
  status: document.getElementById("status"),
  disposisi: document.getElementById("disposisi"),
  keterangan: document.getElementById("keterangan"),
  file: document.getElementById("file"),
  currentFileBox: document.getElementById("currentFileBox")
};

function todayValue() {
  return new Date().toISOString().slice(0, 10);
}

function jenisLabel(jenis) {
  return jenis === "MASUK" ? "Surat Masuk" : "Surat Keluar";
}

function badgeClass(status) {
  const s = (status || "").toLowerCase();
  if (s.includes("baru")) return "badge badge-blue";
  if (s.includes("proses")) return "badge badge-yellow";
  if (s.includes("selesai")) return "badge badge-green";
  return "badge";
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.headers || {})
    }
  });

  let data = {};
  try {
    data = await res.json();
  } catch (_) {}

  if (!res.ok) {
    throw new Error(data.message || "Terjadi kesalahan");
  }
  return data;
}

function openModal(record = null) {
  el.formMessage.textContent = "";
  el.formMessage.className = "message";
  el.suratForm.reset();
  el.suratId.value = "";
  el.file.value = "";
  el.currentFileBox.style.display = "none";
  el.currentFileBox.innerHTML = "";

  if (record) {
    el.modalTitle.textContent = "Edit Surat";
    el.suratId.value = record.id;
    el.jenis.value = record.jenis;
    el.nomor_surat.value = record.nomor_surat;
    el.tanggal_surat.value = record.tanggal_surat;
    el.tanggal_terima.value = record.tanggal_terima;
    el.perihal.value = record.perihal;
    el.asal_tujuan.value = record.asal_tujuan;
    el.status.value = record.status || "Baru";
    el.disposisi.value = record.disposisi || "";
    el.keterangan.value = record.keterangan || "";

    if (record.file_url) {
      el.currentFileBox.style.display = "block";
      el.currentFileBox.innerHTML = `
        File saat ini: <a href="${record.file_url}" target="_blank" rel="noreferrer">${record.file_name || "Lihat file"}</a>
      `;
    }
  } else {
    el.modalTitle.textContent = "Tambah Surat";
    el.jenis.value = "MASUK";
    el.status.value = "Baru";
    el.tanggal_surat.value = todayValue();
    el.tanggal_terima.value = todayValue();
  }

  el.suratModal.classList.remove("hidden");
}

function closeModal() {
  el.suratModal.classList.add("hidden");
}

function renderRows(items, page) {
  if (!items.length) {
    el.suratTable.innerHTML = `
      <tr>
        <td colspan="9" style="text-align:center;padding:24px;">Data belum ada</td>
      </tr>
    `;
    return;
  }

  el.suratTable.innerHTML = items
    .map((item, index) => {
      const fileCell = item.file_url
        ? `<a href="${item.file_url}" target="_blank" rel="noreferrer">Buka File</a>`
        : "-";

      const tanggal = item.tanggal_surat || "-";

      return `
        <tr>
          <td>${(page - 1) * state.limit + index + 1}</td>
          <td><span class="tag">${jenisLabel(item.jenis)}</span></td>
          <td>${window.EOFFICE?.escapeHTML(item.nomor_surat) ?? item.nomor_surat}</td>
          <td>${tanggal}</td>
          <td>${window.EOFFICE?.escapeHTML(item.perihal) ?? item.perihal}</td>
          <td>${window.EOFFICE?.escapeHTML(item.asal_tujuan) ?? item.asal_tujuan}</td>
          <td><span class="${badgeClass(item.status)}">${item.status}</span></td>
          <td>${fileCell}</td>
          <td class="actions">
            <button class="btn-mini" data-action="edit" data-id="${item.id}">Edit</button>
            <button class="btn-mini danger" data-action="delete" data-id="${item.id}">Hapus</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

async function loadStats() {
  const data = await apiFetch("/api/stats");
  el.statTotal.textContent = data.total;
  el.statMasuk.textContent = data.masuk;
  el.statKeluar.textContent = data.keluar;
  el.statHariIni.textContent = data.hari_ini;
}

async function loadSurat() {
  const params = new URLSearchParams();
  params.set("page", state.page);
  params.set("limit", state.limit);
  if (state.search) params.set("q", state.search);
  if (state.jenis) params.set("jenis", state.jenis);

  const data = await apiFetch(`/api/surat?${params.toString()}`);
  state.totalPages = data.totalPages;

  renderRows(data.items, data.page);
  el.pageInfo.textContent = `Halaman ${data.page} dari ${data.totalPages} • Total ${data.total}`;
  el.prevPage.disabled = data.page <= 1;
  el.nextPage.disabled = data.page >= data.totalPages;
}

async function loadAll() {
  try {
    const me = await apiFetch("/api/me");
    el.welcomeText.textContent = `Selamat datang, ${me.user.name} (${me.user.role})`;
    await loadStats();
    await loadSurat();
  } catch (error) {
    window.location.href = "/login.html";
  }
}

async function getSingleSurat(id) {
  return apiFetch(`/api/surat/${id}`);
}

async function saveSurat(e) {
  e.preventDefault();
  el.formMessage.textContent = "Menyimpan data...";
  el.formMessage.className = "message";

  try {
    const id = el.suratId.value.trim();
    const fd = new FormData();

    fd.append("jenis", el.jenis.value);
    fd.append("nomor_surat", el.nomor_surat.value.trim());
    fd.append("tanggal_surat", el.tanggal_surat.value);
    fd.append("tanggal_terima", el.tanggal_terima.value);
    fd.append("perihal", el.perihal.value.trim());
    fd.append("asal_tujuan", el.asal_tujuan.value.trim());
    fd.append("status", el.status.value);
    fd.append("disposisi", el.disposisi.value.trim());
    fd.append("keterangan", el.keterangan.value.trim());

    if (el.file.files && el.file.files[0]) {
      fd.append("file", el.file.files[0]);
    }

    const method = id ? "PUT" : "POST";
    const url = id ? `/api/surat/${id}` : "/api/surat";

    await fetch(url, {
      method,
      credentials: "same-origin",
      body: fd
    }).then(async (res) => {
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan");
      return data;
    });

    el.formMessage.textContent = "Data berhasil disimpan";
    el.formMessage.className = "message success";
    await loadStats();
    await loadSurat();

    setTimeout(() => closeModal(), 500);
  } catch (error) {
    el.formMessage.textContent = error.message;
    el.formMessage.className = "message error";
  }
}

async function deleteSurat(id) {
  const ok = confirm("Yakin ingin menghapus data ini?");
  if (!ok) return;

  try {
    await apiFetch(`/api/surat/${id}`, { method: "DELETE" });
    await loadStats();

    if (state.page > 1 && el.suratTable.children.length === 1) {
      state.page -= 1;
    }

    await loadSurat();
  } catch (error) {
    alert(error.message);
  }
}

async function editSurat(id) {
  try {
    const record = await getSingleSurat(id);
    openModal(record);
  } catch (error) {
    alert(error.message);
  }
}

function applyFilterJenis(value) {
  state.jenis = value;
  state.page = 1;
  loadSurat();
}

document.addEventListener("click", async (e) => {
  const editBtn = e.target.closest("[data-action='edit']");
  const deleteBtn = e.target.closest("[data-action='delete']");

  if (editBtn) {
    await editSurat(editBtn.dataset.id);
  }

  if (deleteBtn) {
    await deleteSurat(deleteBtn.dataset.id);
  }
});

document.getElementById("navMasuk").addEventListener("click", (e) => {
  e.preventDefault();
  el.filterJenis.value = "MASUK";
  applyFilterJenis("MASUK");
});

document.getElementById("navKeluar").addEventListener("click", (e) => {
  e.preventDefault();
  el.filterJenis.value = "KELUAR";
  applyFilterJenis("KELUAR");
});

el.addBtn.addEventListener("click", () => openModal());
el.refreshBtn.addEventListener("click", loadAll);
el.closeModal.addEventListener("click", closeModal);
el.cancelBtn.addEventListener("click", closeModal);
el.suratForm.addEventListener("submit", saveSurat);

el.searchBtn.addEventListener("click", () => {
  state.search = el.searchInput.value.trim();
  state.page = 1;
  loadSurat();
});

el.searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    state.search = el.searchInput.value.trim();
    state.page = 1;
    loadSurat();
  }
});

el.filterJenis.addEventListener("change", (e) => {
  applyFilterJenis(e.target.value);
});

el.prevPage.addEventListener("click", () => {
  if (state.page > 1) {
    state.page -= 1;
    loadSurat();
  }
});

el.nextPage.addEventListener("click", () => {
  if (state.page < state.totalPages) {
    state.page += 1;
    loadSurat();
  }
});

el.logoutBtn.addEventListener("click", async () => {
  await apiFetch("/api/logout", { method: "POST" });
  window.location.href = "/login.html";
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal();
});

loadAll();