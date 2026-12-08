# Product Requirements Document (PRD)

## Aplikasi Web Penyusun Bangun Datar & Pewarnaan Interaktif Berbasis Gestur Tangan (*Touchless 2D Shape Studio*)

### 1. Informasi Dokumen & Latar Belakang

* **Nama Produk:** Touchless 2D Shape Studio (Web Edition)

* **Platform Target:** Aplikasi Web Lokal (`localhost` via Browser Chrome/Edge)

* **Arsitektur Teknologi:**

  * **Backend:** Python (Flask / FastAPI) atau Static Web Server lokal

  * **Computer Vision Engine:** MediaPipe Hands (`@mediapipe/tasks-vision` / `hand_landmarker.task`)

  * **Frontend & Rendering:** HTML5 Canvas (High-DPI Retina Ready), Vanilla JavaScript (ES6+), Tailwind CSS, Lucide Icons

* **Latar Belakang & Justifikasi Akademis:** Menggambar bebas (*freehand air-drawing*) di udara memiliki keterbatasan motorik karena tangan pengguna tidak memiliki tumpuan fisik, sehingga garis cenderung bergetar dan sulit membentuk ilustrasi yang presisi. Aplikasi ini mengatasi masalah tersebut dengan mengubah paradigma interaksi menjadi **Object-Based 2D Shape Manipulation**—pengguna menyusun ilustrasi nyata (seperti rumah, kendaraan, atau robot) dari komponen bangun datar yang dapat dipindahkan, diubah ukurannya (*resize*), dan diwarnai secara instan (*one-tap fill*) menggunakan gestur tangan di depan webcam.

---

### 2. Tujuan & Target Pengguna

* **Tujuan Utama:** Menghadirkan aplikasi *Computer Vision* berbasis web dengan tampilan antarmuka modern yang ramah pengguna (*user-friendly*), stabil di $\ge 30$ FPS, serta mampu menghasilkan karya ilustrasi digital rapi yang dapat disimpan ke format PNG berlatar putih bersih.

* **Target Pengguna:** Mahasiswa/pelajar (media pembelajaran geometri & kreativitas digital), presenter/pengajar, dan pengguna umum.

---

### 3. Persyaratan Fungsional (*Functional Requirements*)

#### A. Manajemen Komponen Bangun Datar (*Shape Objects*)

Setiap bangun datar dirender sebagai objek independen di atas HTML5 Canvas dengan atribut: `id`, `type`, `x`, `y`, `width`, `height`, `fillColor`, `strokeColor`, dan `zIndex`.

1. **Daftar Komponen Dasar:**

   * **Persegi (*Square*):** Rasio sisi 1:1.

   * **Persegi Panjang (*Rectangle*):** Lebar dan tinggi dapat diatur bebas secara independen.

   * **Segitiga (*Triangle*):** Segitiga sama kaki/bebas yang lebar alas dan tingginya bisa diubah (cocok untuk atap rumah, gunung, pohon).

   * **Lingkaran / Elips (*Circle/Oval*):** Dapat diregangkan menjadi lingkaran penuh atau oval (cocok untuk matahari, roda, awan).

2. **Manipulasi Objek:**

   * **Spawn (Tambah Objek):** Mengklik/memilih ikon bangun datar akan memunculkan objek baru di tengah kanvas dengan garis tepi tegas dan isi transparan.

   * **Move (*Drag & Drop*):** Menggeser posisi bangun datar ke koordinat mana pun di area kanvas.

   * **Free Resize (Ubah Ukuran Bebas):** Saat bangun datar dipilih (*selected*), muncul 4 titik pegangan (*corner handles*) di sudut *bounding box*. Pengguna dapat menarik titik sudut untuk mengubah lebar dan tinggi secara bebas.

   * **Layering & Delete:** Mendukung tombol **Bring to Front** (mengatur tumpukan objek depan/belakang) dan **Delete Selected** (menghapus satu objek terpilih).

#### B. Sistem Pewarnaan Instan (*One-Tap Color Fill*)

1. **Palet Warna Modern:** Menyediakan 8 pilihan warna kurasi (*Terracotta Red, Warm Amber, Sky Blue, Emerald Green, Royal Purple, Soft Cream, Charcoal Dark, Pure White*).

2. **Mekanisme *Drop / Fill*:** Pengguna memilih warna dari palet, mengaktifkan mode **Bucket Fill**, lalu mengarahkan jari ke bagian dalam bangun datar mana pun. Sistem melakukan pengecekan geometri (*Point-in-Polygon* / *Bounding Box Hit-Test*) dan langsung mengisi seluruh area bangun datar tersebut secara penuh dan rapi tanpa keluar garis.

#### C. Kontrol Gestur Tangan (*Hand Gesture Controls*)

Sistem membaca 21 titik *landmark* tangan secara *real-time* dengan filter *Exponential Moving Average (EMA)* agar pergerakan kursor halus tanpa getaran:

| Gestur Tangan | Kondisi Jari | Mode & Aksi Sistem |
| :--- | :--- | :--- |
| **1 Jari (Telunjuk)** | Hanya telunjuk terangkat | **Point / Fill / Select Mode:** Memilih objek bangun datar, menekan tombol menu web (dengan *dwell-time* 0.5 detik), atau menumpahkan warna (*Drop Fill*) ke dalam bangun datar. |
| **Cubit (*Pinch*)** | Ujung ibu jari (`4`) & telunjuk (`8`) merapat ($\text{jarak} < 35\text{px}$) | **Grab / Drag / Resize Mode:** Jika mencubit bagian tengah bangun datar $\rightarrow$ menggeser posisi objek (*Drag*). Jika mencubit titik sudut objek terpilih $\rightarrow$ mengubah ukuran lebar & tinggi (*Resize*). |
| **2 Jari (Telunjuk & Tengah)** | Telunjuk & tengah terangkat rapat | **Hover / Safe Move Mode:** Menggerakkan kursor bebas melintasi kanvas tanpa menggeser objek atau menumpahkan warna secara tidak sengaja. |
| **5 Jari Terbuka (Tahan 2 Detik)** | Semua jari terbuka diam | **Quick Save Gesture:** Memicu hitung mundur visual dan menyimpan hasil karya ke file PNG. |

#### D. Fitur Ekspor & Penyimpanan (*Pure White Canvas Export*)

1. **Menu Simpan (*Save Artwork*):** Tersedia tombol **Simpan PNG** di antarmuka web maupun lewat gestur 5 jari.

2. **Hasil Simpan Bersih (Tanpa Wajah/Webcam):** Saat disimpan, sistem hanya merender ulang seluruh objek bangun datar dan warnanya ke atas **kanvas putih solid (`#FFFFFF`)** tanpa menyertakan tangkapan gambar wajah/latar belakang webcam.

3. **Nama File Otomatis:** Terunduh otomatis sebagai `Karya_BangunDatar_YYYYMMDD_HHMMSS.png`.

---

### 4. Spesifikasi Desain Frontend & UI/UX (*Design System & Visual Engineering*)

Antarmuka web dirancang menggunakan standar **Modern Spatial Creative Studio** dengan pendekatan *Dark Glassmorphism* dan *Tactile Micro-Interactions* agar terasa seperti perangkat lunak desain profesional sekaligus ramah dioperasikan dengan jari dari jarak jauh.

#### A. Design Tokens (Warna & Tipografi)

* **Font Utama:** `Plus Jakarta Sans` atau `Inter` (Google Fonts) untuk keterbacaan tinggi pada jarak 60–100 cm dari layar laptop.

* **Font Monospace:** `JetBrains Mono` untuk indikator koordinat, FPS, dan dimensi objek (`W x H`).

* **Palet Warna Antarmuka (Dark Slate Theme):**

  * **App Background:** `#090D16` (Deep Obsidian Slate)

  * **Glass Panel Surface:** `rgba(17, 24, 39, 0.72)` dengan `backdrop-filter: blur(16px)` dan border `1px solid rgba(255, 255, 255, 0.10)`

  * **Primary Accent (Interactive / Active):** `#38BDF8` (*Electric Sky Cyan* dengan efek *soft glow* `0 0 20px rgba(56, 189, 248, 0.35)`)

  * **Secondary Accent (Pinch / Grab State):** `#F59E0B` (*Warm Amber* saat pengguna melakukan gestur cubit)

  * **Success Action (Save / Export):** `#10B981` (*Emerald Green* dengan gradasi `linear-gradient(135deg, #10B981, #059669)`)

  * **Danger Action (Delete / Reset):** `#EF4444` (*Coral Red*)

  * **Text Primary & Muted:** `#F8FAFC` (judul/label utama) dan `#94A3B8` (sub-label/instruksi singkat)

#### B. Arsitektur Tata Letak Spasial (*Spatial HUD Layout*)

* **Viewport Locked (`100vh` / `overflow: hidden`):** Seluruh aplikasi muat dalam satu layar penuh tanpa *scrollbar* agar tidak terganggu saat menggerakkan tangan.

* **1. Top Floating Header (`height: 64px`, margin `12px`):**

  * **Kiri:** Identitas aplikasi dengan ikon gradien + *Live Pill Badge* hijau berkedip (`LIVE • 60 FPS`).

  * **Tengah (Dynamic Mode Pill):** Kapsul status besar di tengah atas yang berubah warna dan teks secara dinamis sesuai gestur pengguna (contoh: `✋ HOVER AMAN`, `☝️ MODE ISI WARNA`, `🤏 MENGGESER OBJEK`), membantu pengguna memahami status tangan tanpa harus menebak.

  * **Kanan:** *Slider* transparan untuk mengatur **Opasitas Kamera (`0% – 60%`)** di balik kanvas, tombol **Reset**, dan tombol utama **Simpan PNG**.

* **2. Left Floating Shape Dock (`width: 88px`, tombol besar `60x60px`):**

  * Didesain dengan tombol berukuran besar dan jarak antar-tombol (`gap: 14px`) yang lega agar mudah ditunjuk menggunakan jari dari jarak jauh (*Fitts's Law* untuk *touchless UI*).

  * Berisi ikon vektor presisi untuk: **Persegi**, **Persegi Panjang**, **Segitiga**, **Lingkaran**, dipisahkan garis tipis dengan tombol aksi objek: **Layer Up** (`Bring to Front`) dan **Hapus** (`Trash`).

* **3. Center Interactive Stage (Kanvas Utama 16:9 dengan *Blueprint Grid*):**

  * Bingkai kanvas bersudut membulat (`border-radius: 20px`) dengan pola titik-titik presisi (*dot-matrix grid* `#1E293B`) di latar belakang untuk membantu pengguna meluruskan posisi objek (seperti menyusun atap di atas dinding rumah).

  * **Visualisasi Selection Box:** Objek yang sedang aktif dikelilingi garis putus-putus biru cyan (`#38BDF8`) dengan **4 titik pegangan sudut (*corner handles*)** berbentuk lingkaran putih bertepi biru (`radius: 10px`) yang membesar saat kursor mendekat.

* **4. Bottom Floating Studio Bar (Palet Warna & Switcher Mode):**

  * Terletak melayang di bagian bawah kanvas agar tidak menutupi area tengah.

  * **Kiri:** *Segmented Toggle Switch* besar antara **Mode Transformasi (Geser/Resize)** dan **Mode Ember Cat (Drop Warna)**.

  * **Kanan:** 8 lingkaran swatch warna (`38x38px`) dengan cincin indikator aktif (*active ring*) yang membesar (`scale(1.18)`) saat dipilih.

#### C. Kursor Gestur Interaktif & *Micro-Interactions*

1. **Custom Virtual Cursor (Dirender di atas Canvas):**

   * **Hover Mode (2 Jari):** Cincin ganda semi-transparan berwarna putih (`rgba(255,255,255,0.8)`).

   * **Point / Fill Mode (1 Jari):** Titik inti berwarna sesuai warna cat yang dipilih dengan lingkaran luar bercahaya.

   * **Pinch / Grab Mode (Cubit):** Kursor mengecil dan berubah menjadi ikon/cincin solid berwarna **Amber (`#F59E0B`)** sebagai umpan balik taktil visual bahwa objek sedang "terjepit".

2. **Dwell-Time Progress Ring (Anti-Misclick):**

   * Ketika kursor jari diarahkan ke tombol UI mana pun di web, muncul **animasi lingkaran progres (SVG stroke-dashoffset)** mengelilingi kursor selama `0.5 detik` sebelum tombol terpicu. Ini mencegah tombol tertekan secara tidak sengaja saat tangan hanya melintas.

3. **Toast Notification & Panduan Gestur Cepat (*Collapsible Cheat-Sheet*):**

   * Notifikasi *toast* modern muncul di sudut kanan atas saat objek ditambahkan, dihapus, atau berhasil disimpan ke PNG.

   * Sudut kiri bawah memiliki kartu panduan mini (*Gesture Cheat-Sheet*) dengan ikon gestur jari yang ringkas agar penguji/dosen langsung paham cara memainkannya saat demo.

---

### 5. Persyaratan Non-Fungsional

* **Responsivitas Tinggi:** *Coordinate smoothing* menggunakan rumus $\text{pos}_{\text{baru}} = \text{pos}_{\text{lama}} + \alpha (\text{pos}_{\text{mentah}} - \text{pos}_{\text{lama}})$ dengan $\alpha = 0.35$.

* **Toleransi Sentuhan (*Hit-Box Tolerance*):** Area deteksi cubitan pada sudut *resize* diperbesar hingga radius `25px` agar pengguna mudah menangkap sudut bangun datar menggunakan jari di udara.

* **Kemandirian Aset:** Semua ikon bangun datar dan UI dirender menggunakan SVG/CSS bersih sehingga tidak bergantung pada file gambar eksternal yang rawan *broken link*.

---

### 6. Alur Penggunaan (*User Scenario*: Membuat Gambar Rumah)

1. Pengguna membuka aplikasi web di browser dan mengizinkan akses webcam.

2. Pengguna mengarahkan jari ke panel kiri untuk memunculkan **Kotak** (sebagai dinding rumah), lalu mencubit dan menggesernya ke bagian bawah kanvas.

3. Pengguna menambahkan **Segitiga** (sebagai atap), mencubit sudutnya untuk melebarkan alas segitiga agar pas dengan lebar dinding kotak, lalu menggesernya tepat ke atas kotak.

4. Pengguna menambahkan dua **Persegi Panjang** kecil dan mengatur ukurannya untuk dijadikan pintu dan jendela.

5. Pengguna beralih ke **Mode Isi Warna**, memilih warna Merah untuk atap, Krem untuk dinding, dan Cokelat untuk pintu dengan cukup menunjuk bagian dalam masing-masing bangun datar.

6. Pengguna menekan tombol **Simpan PNG** $\rightarrow$ file gambar rumah dengan latar putih bersih langsung terunduh ke laptop.