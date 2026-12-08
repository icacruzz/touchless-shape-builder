# Touchless 2D Shape Studio

Aplikasi web penyusun bangun datar & pewarnaan interaktif berbasis gestur tangan (*Computer Vision*) menggunakan **MediaPipe Tasks Vision JS** dan **HTML5 Canvas**.

## Cara Menjalankan di VS Code

1. Buka folder proyek `Touchless_Shape_Builder` di **VS Code**.
2. Buka terminal terintegrasi (`Ctrl + ~` atau `Terminal -> New Terminal`).
3. Jalankan server lokal Python:
   ```bash
   python server.py
   ```
4. Buka browser **Chrome** atau **Edge**, lalu akses:
   ```
   http://localhost:8000
   ```
5. Izinkan akses **Webcam** saat diminta oleh browser.

## Kontrol Gestur Tangan

- **☝️ 1 Jari (Telunjuk):** Pilih objek, isi warna (*Drop Warna*), atau arahkan ke tombol menu selama `0.5 detik` (*Dwell-Time*) untuk menekan tombol.
- **🤏 Cubit (Ibu Jari + Telunjuk):** Cubit bagian tengah objek untuk **Drag & Drop**, atau cubit salah satu dari 4 sudut biru (*corner handles*) untuk **Free Resize**.
- **✌️ 2 Jari (Telunjuk & Tengah):** **Hover Aman** — menggerakkan kursor tanpa menggeser objek atau menumpahkan warna.
- **🖐️ 5 Jari Terbuka (Tahan 2 Detik):** **Quick Save** — mengunduh karya ke format PNG berlatar putih bersih (`#FFFFFF`).
